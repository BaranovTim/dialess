import React from 'react';
import type { Call, CallEvent } from '../../lib/api';
import { mmss } from '../../lib/format';
import { Bubble, SysLine } from '../../ui/kit';

export function EventRow({ e, c, showOriginal }: { e: CallEvent; c: Call; showOriginal: boolean }) {
  const time = e.t_offset_s != null ? mmss(e.t_offset_s) : undefined;
  const text = e.text_user_lang, orig = e.text_original;
  if (e.kind === 'turn') {
    const body = text != null ? text : orig || '';
    const o = showOriginal && orig && text != null && orig !== text ? orig : text == null && orig ? 'Translating…' : null;
    if (e.speaker === 'user') return <Bubble who="You" time={time} text={body} orig={o} mine />;
    if (e.speaker === 'ai') return <Bubble who="Dialess" time={time} text={body} orig={o} ai />;
    return <Bubble who={c.business_name || 'Business'} time={time} text={body} orig={o} name={c.business_name || c.to_e164} />;
  }
  if (e.kind === 'shield') return <SysLine icon="shield" tone="ok" text={text || ''} />;
  if (e.kind === 'question') return <SysLine icon="help" text={'Dialess asked you: ' + (text || '')} />;
  if (e.kind === 'answer') return <Bubble who="Your answer" time={time} text={text || ''} mine />;
  if (e.kind === 'hint') return <Bubble who="Your hint" time={time} text={text || ''} mine hint />;
  if (e.kind === 'takeover') return <SysLine icon="hand" text={text || ''} />;
  const m = e.meta || {};
  if (m.type === 'preset') return <SysLine icon="msg" tone="ok" text={text || ''} />;
  if (m.type === 'offline') return <SysLine icon="bell" tone="warn" text={text || ''} />;
  if (m.type === 'limit_check') return <SysLine icon={m.verdict === 'allowed' ? 'check' : 'alert'} tone={m.verdict === 'allowed' ? 'ok' : 'warn'} text={text || ''} />;
  return <SysLine icon={m.type === 'ended' || m.type === 'user_end' ? 'phone-off' : 'lock'} text={text || ''} />;
}
