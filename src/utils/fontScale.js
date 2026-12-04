// Tamaño de letra configurable por usuario (se guarda en este navegador).
//
// Todo Tailwind está en "rem", y el tamaño base lo fija `html { font-size }`
// en index.css (80.5%). Cambiar ese porcentaje escala TODA la interfaz
// (textos, espacios y anchos) de forma pareja, sin tocar cada componente.
// "normal" es el tamaño de siempre; los otros dos lo agrandan.

const STORAGE_KEY = "confirmo-font-scale";

export const FONT_SCALES = [
  { value: "normal", label: "A", title: "Letra normal", percent: "80.5%" },
  { value: "grande", label: "A", title: "Letra grande", percent: "88%" },
  { value: "muy-grande", label: "A", title: "Letra muy grande", percent: "95%" },
];

export function getFontScale() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return FONT_SCALES.some((s) => s.value === saved) ? saved : "normal";
  } catch {
    return "normal";
  }
}

export function applyFontScale(value) {
  const scale = FONT_SCALES.find((s) => s.value === value) || FONT_SCALES[0];
  if (typeof document !== "undefined") {
    document.documentElement.style.fontSize = scale.percent;
  }
  return scale.value;
}

export function setFontScale(value) {
  const applied = applyFontScale(value);
  try {
    localStorage.setItem(STORAGE_KEY, applied);
  } catch {
    // sin localStorage: vale solo para esta sesión
  }
  return applied;
}
