export function shouldPick(s, repick) {
  return !!s.options.autoPick && (repick || (!s.pick && !s.pickFailed));
}

export function pickerWarning(error) {
  const reason = /api_error/.test(error.message) ? 'Claude API error' : /timed out/.test(error.message) ? 'timeout' : 'picker unavailable';
  return `Skills: ${reason}. Using project settings for this chat. Right-click Skills to retry.`;
}
