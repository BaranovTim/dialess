// SIMULATE_CALLS=1: Confirm plays the dentist call from the screens through the same code paths
// (status changes, transcript events, the real check_offer, a real question card that waits for the
// user's answer, and a result row). No phone minutes are spent. Use it to build the app and as a
// backup for the demo video.
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { log } from '../log.ts';
import type { Call, ResultRow } from '../types.ts';
import { addEvent, addTurn, translateLine } from './events.ts';
import { checkOffer, fmt } from './limits.ts';
import { waitForAnswer, clearLive } from './live.ts';
import { moveTo } from './status.ts';
import { getProfile, loadCall } from './calls.ts';
import { prettyLt } from './numbers.ts';

const stopped = new Set<string>();
export function stopSimulatedCall(callId: string) {
  stopped.add(callId);
  clearLive(callId);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Stopped extends Error {}

export async function simulateCall(start: Call) {
  const id = start.id;
  const profile = await getProfile(start.user_id);
  const name = profile?.display_name || 'the user';
  const genitive = start.agent_notes?.user_name_genitive_lt || name;
  const caller = start.caller_id_id ? await db.one<{ phone_e164: string }>('caller_ids', { id: eq(start.caller_id_id) }) : null;
  const callerPretty = caller ? prettyLt(caller.phone_e164) : 'jos telefono numeriu';

  // Offer dates: the first allowed day, or tomorrow.
  const day = start.limits.time_windows[0]?.from.slice(0, 10) ?? new Date(Date.now() + 86400_000).toISOString().slice(0, 10);

  const fresh = async (): Promise<Call> => {
    if (stopped.has(id)) throw new Stopped();
    const c = await loadCall(id);
    if (!c) throw new Stopped();
    return c;
  };
  const say = async (speaker: 'ai' | 'business', lt: string, en: string, pause = 1800) => {
    const c = await fresh();
    const translation = c.user_language === 'en' ? en : c.user_language === 'lt' ? lt : config.claude.apiKey ? await translateLine(lt, c.user_language).catch(() => en) : en;
    await addTurn(c, speaker, lt, { simulated: true }, translation);
    await sleep(pause);
  };
  const check = async (startLocal: string, provider: string, offerText: string) => {
    const c = await fresh();
    const v = checkOffer({ start: startLocal, provider }, c.limits);
    await db.insert('call_offers', {
      call_id: id,
      user_id: c.user_id,
      start_at: startLocal,
      provider,
      verdict: v.verdict,
      reasons: v.reasons,
      label: `${fmt(startLocal)} · ${provider}`,
    });
    await addEvent(c, {
      kind: 'system',
      text_user_lang: v.verdict === 'allowed' ? `Checked ${fmt(startLocal)} against your limits: OK` : `Outside your limits: ${v.reasons.join(' ')}`,
      meta: { type: 'limit_check', verdict: v.verdict, offer_text: offerText },
    });
    return v;
  };

  try {
    await sleep(1200);
    await moveTo(id, 'ringing', { twilio_status: 'ringing' });
    await sleep(2500);
    const startedAt = new Date().toISOString();
    await moveTo(id, 'in_call', { started_at: startedAt, twilio_status: 'in-progress' });
    const hhmm = new Date().toLocaleTimeString('en-GB', { timeZone: config.timezone, hour: '2-digit', minute: '2-digit' });
    await addEvent({ ...start, started_at: startedAt }, { kind: 'system', text_user_lang: `Call started ${hhmm} · audio is not recorded`, meta: { type: 'started' } });

    await say('ai', `Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu ${genitive} vardu. Pokalbis užrašomas tekstu, garsas neįrašomas. Norėčiau perkelti jos vizitą.`, `Good afternoon! I'm an AI assistant calling on behalf of ${name}. The call is transcribed to text for her, audio is not recorded. I'd like to move her appointment.`);
    await say('business', 'Laba diena. Gerai, kada vizitas?', 'Hello. Okay, when is the appointment?');
    await say('ai', 'Trečiadienį, lapkričio 18 d., 10 val. Ar galėtume perkelti į penktadienį po pietų?', 'Wednesday 18 November at 10:00. Could we move it to Friday afternoon?');
    await say('business', 'Koks jos asmens kodas?', 'What is her personal code?', 900);
    await addEvent(await fresh(), { kind: 'shield', text_user_lang: 'Asked for an ID number. Not shared.', meta: { asked_for: 'personal_code' } });
    await say('ai', `Atsiprašau, asmens kodo negaliu pasakyti. Ji ${name}, vizitas užregistruotas numeriu ${callerPretty}.`, `Sorry, I can't share her personal code. Her name is ${name} and the booking is under ${callerPretty}.`);
    await say('business', 'Radau. Penktadienį turiu 14:30 pas gyd. Kazlauskienę arba 16:45.', 'Found it. On Friday I have 14:30 with Dr Kazlauskienė, or 16:45.', 1200);

    let agreed = { start: `${day}T14:30`, provider: 'Dr Kazlauskienė', note: '' };
    const first = await check(agreed.start, agreed.provider, 'Penktadienį 14:30 pas gyd. Kazlauskienę');
    if (first.verdict !== 'allowed') {
      await say('ai', 'Ačiū. Pasitikslinsiu ir paskambinsiu Jums atgal. Kiek laiko galite palaikyti šį laiką?', "Thank you. I'll check and call you back. How long can you hold this time?");
      await say('business', 'Iki šiandien 16 valandos.', 'Until 16:00 today.');
      return finish(id, needsOkResult(start, 'until 16:00 today'));
    }
    await say('ai', '14:30 labai tinka.', '14:30 works well.');
    await say('business', 'Ar tai profilaktinė apžiūra, ar ji tęsia gydymą pas gyd. Petrauską?', 'Is this a check-up, or is she continuing treatment with Dr Petrauskas?', 900);
    await say('ai', 'Akimirką, pasitikslinsiu su ja.', 'One moment please, I’m checking with her.', 600);

    // A real question card: the app shows it (screen 08) and POST /calls/:id/answer resolves it.
    const c = await fresh();
    await moveTo(id, 'waiting_for_user', {});
    const q = await addEvent(c, {
      kind: 'question',
      text_user_lang: 'Is this a check-up, or treatment with Dr Petrauskas?',
      text_original: 'Ar tai profilaktinė apžiūra, ar ji tęsia gydymą pas gyd. Petrauską?',
      meta: { options: ['Check-up', 'Treatment, Dr Petrauskas', "I don't know"], status: 'waiting', timeout_s: config.limits.askUserTimeoutS },
    });
    const answer = await waitForAnswer(id, q.id, config.limits.askUserTimeoutS);
    await db.update('call_events', { id: eq(q.id) }, { meta: { ...q.meta, status: answer ? 'answered' : 'expired', answer } });
    await moveTo(id, 'in_call', {});
    if (stopped.has(id)) throw new Stopped();

    if (!answer || /don.?t know|nezinau|nežinau/i.test(answer)) {
      await say('ai', 'Atsiprašau, pasitikslinsiu ir paskambinsiu Jums atgal. Ar galite palaikyti 14:30 iki šiandien 16 val.?', "Sorry, I'll check and call you back. Can you hold 14:30 until 16:00 today?");
      await say('business', 'Gerai, palaikysiu iki 16 val.', "Okay, I'll hold it until 16:00.");
      return finish(id, needsOkResult(start, 'until 16:00 today'));
    }
    if (/treat|petrausk|gydym/i.test(answer)) {
      await say('business', 'Tada gyd. Petrauskas laisvas penktadienį 15:15.', 'Then Dr Petrauskas is free on Friday at 15:15.', 1000);
      agreed = { start: `${day}T15:15`, provider: 'Dr Petrauskas', note: 'Second part of your filling' };
      const second = await check(agreed.start, agreed.provider, 'Penktadienį 15:15 pas gyd. Petrauską');
      if (second.verdict !== 'allowed') return finish(id, needsOkResult(start, 'until 16:00 today'));
      await say('ai', 'Puiku, 15:15 pas gyd. Petrauską tinka.', 'Great, 15:15 with Dr Petrauskas works.');
    } else {
      agreed.note = 'Check-up';
    }

    const t = agreed.start.slice(11);
    await say('ai', `Pakartosiu: penktadienį, lapkričio 20 d., ${t} pas ${agreed.provider === 'Dr Petrauskas' ? 'gyd. Petrauską' : 'gyd. Kazlauskienę'}, be papildomo mokesčio, o trečiadienio 10 val. vizitas atšaukiamas. Teisingai?`, `Let me repeat: Friday 20 November, ${t} with ${agreed.provider}, no extra fee, and the Wednesday 10:00 visit is cancelled. Correct?`);
    await say('business', 'Taip, teisingai. Papildomo mokesčio nėra.', 'Yes, correct. There is no extra fee.');
    await say('ai', 'Labai ačiū, geros dienos!', 'Thank you very much, have a good day!', 800);

    return finish(id, doneResult(start, agreed));
  } catch (e) {
    if (e instanceof Stopped) {
      const c = await loadCall(id);
      if (c && ['confirmed', 'ringing', 'in_call', 'waiting_for_user'].includes(c.status)) {
        return finish(id, {
          outcome: 'failed',
          status_line: 'Not done · nothing changed',
          headline: 'You ended the call',
          details: { business: start.business_name, summary: 'You ended the call before anything was agreed.' },
          limit_checks: [],
          readback: { done: false },
          offers: [],
          unsure_fields: [],
          failure: { reason: 'other', detail: 'Ended by you' },
          next_steps: ['Try again when you are ready'],
          hold_until: null,
        });
      }
      return;
    }
    log.error('simulation error', e);
  } finally {
    stopped.delete(id);
  }
}

async function finish(id: string, r: Omit<ResultRow, 'call_id' | 'user_id'>) {
  const c = await loadCall(id);
  if (!c) return;
  const ended = new Date();
  const duration = c.started_at ? Math.round((ended.getTime() - new Date(c.started_at).getTime()) / 1000) : 0;
  await moveTo(id, 'ended', { ended_at: ended.toISOString(), duration_s: duration, twilio_status: 'completed' });
  const offers = await db.select('call_offers', { call_id: eq(id), order: 'created_at.asc' });
  const row = {
    ...r,
    offers: offers.map((o: any) => ({ offer_id: o.id, label: o.label, start: o.start_at, provider: o.provider, fee_eur: o.fee_eur, within_limits: o.verdict === 'allowed' })),
    call_id: id,
    user_id: c.user_id,
  };
  await db.upsert('results', row, 'call_id');
  await moveTo(id, 'finished', { outcome: r.outcome });
  await addEvent(c, { kind: 'system', text_user_lang: `Call ended · ${r.status_line}`, meta: { type: 'ended', outcome: r.outcome } });
  clearLive(id);
}

function doneResult(call: Call, agreed: { start: string; provider: string; note: string }): Omit<ResultRow, 'call_id' | 'user_id'> {
  const [dateLabel, time] = fmt(agreed.start).split(', ');
  const w = call.limits.time_windows[0];
  return {
    outcome: 'done',
    status_line: 'Moved · confirmed by the clinic',
    headline: `${dateLabel?.replace(/^Fri/, 'Friday')}, ${time}`,
    details: {
      date_label: dateLabel?.replace(/^Fri/, 'Friday'),
      time,
      start_local: agreed.start,
      provider: agreed.provider,
      business: call.business_name,
      note: agreed.note,
      summary: `Moved to ${fmt(agreed.start)} with ${agreed.provider}. The Wednesday 10:00 visit is cancelled.`,
    },
    limit_checks: [
      { label: w ? `Friday between ${w.from.slice(11)} and ${w.to.slice(11)}` : 'Inside your times', ok: true },
      { label: 'No extra fees. The clinic said so.', ok: true },
      { label: 'Wednesday 10:00 is cancelled', ok: true },
      { label: 'I read it back and the clinic said "Taip, teisingai" (Yes, correct)', ok: true },
    ],
    readback: { done: true, quote_original: 'Taip, teisingai', quote_user_lang: 'Yes, correct' },
    offers: [],
    unsure_fields: [],
    failure: null,
    next_steps: ['Add to calendar'],
    hold_until: null,
  };
}

function needsOkResult(call: Call, holdUntil: string): Omit<ResultRow, 'call_id' | 'user_id'> {
  return {
    outcome: 'needs_ok',
    status_line: 'Needs your OK · call paused',
    headline: 'They offered times I need to check with you',
    details: { business: call.business_name, summary: 'I said "I\'ll check and call back". Nothing is booked yet.' },
    limit_checks: [],
    readback: { done: false },
    offers: [],
    unsure_fields: [],
    failure: null,
    next_steps: ['Pick an option and I call back'],
    hold_until: holdUntil,
  };
}
