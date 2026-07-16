export const safeRelativePath = (value: string | null, fallback: string): string =>
  value?.startsWith('/') === true && !value.startsWith('//') ? value : fallback;
