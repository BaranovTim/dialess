// Country calling codes for the phone number pop-up. [ISO, name, code without +]
export type Country = [string, string, string];
export const COUNTRIES: Country[] = [['LT','Lithuania','370'],['LV','Latvia','371'],['EE','Estonia','372'],['MD','Moldova','373'],['UA','Ukraine','380'],['PL','Poland','48'],
  ['BY','Belarus','375'],['GE','Georgia','995'],['AM','Armenia','374'],['AZ','Azerbaijan','994'],['KZ','Kazakhstan','7'],['RU','Russia','7'],['UZ','Uzbekistan','998'],
  ['KG','Kyrgyzstan','996'],['TJ','Tajikistan','992'],['DE','Germany','49'],['GB','United Kingdom','44'],['IE','Ireland','353'],['FR','France','33'],['ES','Spain','34'],
  ['PT','Portugal','351'],['IT','Italy','39'],['NL','Netherlands','31'],['BE','Belgium','32'],['AT','Austria','43'],['CH','Switzerland','41'],['DK','Denmark','45'],
  ['SE','Sweden','46'],['NO','Norway','47'],['FI','Finland','358'],['CZ','Czechia','420'],['SK','Slovakia','421'],['HU','Hungary','36'],['RO','Romania','40'],
  ['BG','Bulgaria','359'],['GR','Greece','30'],['HR','Croatia','385'],['RS','Serbia','381'],['SI','Slovenia','386'],['TR','Turkey','90'],['IL','Israel','972'],
  ['AE','United Arab Emirates','971'],['IN','India','91'],['PK','Pakistan','92'],['BD','Bangladesh','880'],['PH','Philippines','63'],['VN','Vietnam','84'],
  ['ID','Indonesia','62'],['CN','China','86'],['JP','Japan','81'],['KR','South Korea','82'],['NG','Nigeria','234'],['GH','Ghana','233'],['KE','Kenya','254'],
  ['ZA','South Africa','27'],['EG','Egypt','20'],['US','United States','1'],['CA','Canada','1'],['MX','Mexico','52'],['BR','Brazil','55'],['AR','Argentina','54'],['AU','Australia','61']];

export const byIso = (iso: string) => COUNTRIES.find((c) => c[0] === iso);

/** "+37369123456" → Moldova + "69123456". Longest matching code wins; `pref` breaks ties (+1, +7). */
export function splitPhone(raw: string, pref: Country): { c: Country; local: string } {
  let v = String(raw || '').replace(/[^\d+]/g, '');
  if (v.startsWith('00')) v = '+' + v.slice(2);
  if (v.startsWith('+')) {
    const d = v.slice(1);
    let best: Country | undefined;
    for (const c of COUNTRIES) if (d.startsWith(c[2]) && (!best || c[2].length > best[2].length)) best = c;
    if (best) return { c: pref[2] === best[2] ? pref : best, local: d.slice(best[2].length) };
  }
  return { c: pref, local: v.replace(/\D/g, '') };
}

export function joinPhone(code: string, local: string): string {
  let d = String(local || '').replace(/\D/g, '');
  if (code !== '39') d = d.replace(/^0+/, ''); // drop the national 0 (Italy keeps it)
  if (code === '370' && /^8\d{8}$/.test(d)) d = d.slice(1); // Lithuanian 8 6xx…
  return d ? '+' + code + d : '';
}
