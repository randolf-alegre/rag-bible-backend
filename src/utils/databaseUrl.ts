export function encodeDatabaseUrl(value: string) {
  try {
    new URL(value);
    return value;
  } catch {
    const match = value.match(/^(postgres(?:ql)?:\/\/)([^@]*)@(.*)$/s);
    if (!match) return value;

    const [, scheme, userinfo, rest] = match;
    const colon = userinfo.indexOf(":");
    if (colon < 0) return value;

    const user = userinfo.slice(0, colon);
    const password = userinfo.slice(colon + 1);
    return `${scheme}${encodeURIComponent(user)}:${encodeURIComponent(password)}@${rest}`;
  }
}
