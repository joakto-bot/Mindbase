export function statusQuestion(text) {
  const q = String(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l')
    .trim().replace(/[?!.]+$/, '').trim().replace(/\s+/g, ' ');
  return /^(?:(?:wy)?tlumacz |wyjasnij |powiedz )?(?:co (?:teraz )?(?:robisz|robiles|zrobiles|sie (?:tu )?dzieje)|jak (?:idzie|postepy)|jaki jest status|what are you doing|what did you do|what have you done|how is it going|status update)$/.test(q);
}

export function priorityQuestion(s, text) {
  return s?.status === 'running' && !s.loop?.active && s.options?.route !== 'multi' && statusQuestion(text);
}
export function shouldPick(s, task, repick) {
  return !!s.options.autoPick && (repick || (!s.pick && !s.pickFailed && !statusQuestion(task)));
}

export function pickerWarning(error) {
  const reason = /api_error/.test(error.message) ? 'Claude API error' : /timed out/.test(error.message) ? 'timeout' : 'picker unavailable';
  return `Skills: ${reason}. Using project settings for this chat. Right-click Skills to retry.`;
}
