// A greeting should not lock in an empty tool set or a cheap model for the first real task.
export function deferSelection(task, options, repick) {
  return !repick && !options.autoOnce && options.route !== 'multi' &&
    /^(hi|hello|hey|thanks|thank you|cześć|czesc|hej|siema|dzień dobry|dzien dobry|dzięki|dzieki|dziękuję|dziekuje)[!. ]*$/iu.test(String(task).trim());
}

export function shouldPick(s, repick) {
  return !!s.options.autoPick && (repick || (!s.pick && !s.pickFailed));
}

export function pickerWarning(error) {
  const reason = /api_error/.test(error.message) ? 'AI API error' : /timed out/.test(error.message) ? 'timeout' : 'picker unavailable';
  return `Skills: ${reason}. Using project settings for this chat. Right-click Skills to retry.`;
}
