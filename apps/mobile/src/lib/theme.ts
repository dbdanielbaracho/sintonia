import { StyleSheet } from 'react-native';

export const C = {
  g1: '#7b2ff7', g2: '#f107a3', fg: '#1d1b26', muted: '#7a7687', line: '#ebe8f1', soft: '#f6f3fb',
  like: '#18c98b', nope: '#ff4f6e', super: '#2fa4ff', gold: '#f5b400', boost: '#a55cff', white: '#fff',
};
export const GRAD = [C.g1, C.g2] as const;

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  pad: { padding: 18 },
  h1: { fontSize: 28, fontWeight: '800', color: C.fg, marginBottom: 8 },
  h2: { fontSize: 22, fontWeight: '800', color: C.fg, marginBottom: 8 },
  h4: { fontSize: 12, fontWeight: '700', color: C.muted, textTransform: 'uppercase', letterSpacing: 1, marginTop: 18, marginBottom: 6 },
  label: { fontSize: 14, fontWeight: '600', color: C.fg, marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1.5, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.fg, backgroundColor: '#fff' },
  muted: { color: C.muted },
  error: { color: C.nope, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, borderWidth: 1.5, borderColor: C.line, backgroundColor: '#fff' },
  chipOn: { borderColor: C.g2, backgroundColor: '#fdeefa' },
  chipText: { fontSize: 14, color: C.fg },
  chipTextOn: { color: C.g2, fontWeight: '600' },
  btn: { borderRadius: 99, paddingVertical: 15, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  btnOutline: { borderWidth: 1.5, borderColor: C.line, backgroundColor: '#fff' },
  link: { color: C.g1, fontWeight: '600', textAlign: 'center', padding: 10 },
});
