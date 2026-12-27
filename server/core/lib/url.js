/** The origin of an address ('https://nas.lan:5006'), or '' when it is not one. */
export const originOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };
