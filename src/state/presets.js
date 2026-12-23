export const PRESETS = {
  guided: {
    name: 'Guided',
    detail: 'One column, numbered steps, large targets and plain explanations.',
    steps: true, explain: true, patternSide: true, palette: 'full', ledgerCollapsed: true, floating: false
  },
  professional: {
    name: 'Professional',
    detail: 'Chart and numbers side by side, dense tables, validation always visible.',
    steps: false, explain: false, patternSide: true, palette: 'full', ledgerCollapsed: false, floating: false
  },
  chartFocus: {
    name: 'Chart Focus',
    detail: 'The chart fills the screen with a slim key rail.',
    steps: false, explain: false, patternSide: false, palette: 'rail', ledgerCollapsed: true, floating: true
  }
};

export const presetFor = (id) => PRESETS[id] ?? PRESETS.guided;
