export const ROLES = [
  { id: 'standard', name: 'Standard', detail: 'Browse, create, edit and export.' },
  { id: 'pro', name: 'Pro', detail: 'Adds ledger rows, written-instruction options and grading tables.' },
  { id: 'admin', name: 'Admin', detail: 'Adds the full Inspector, sync setup, revision pruning and vault reset.' }
];

const NEEDS = { ledgerRows: 1, writtenOptions: 1, grading: 1, inspector: 2, sync: 2, pruning: 2, reset: 2 };

export const can = (role, capability) => ROLES.findIndex(({ id }) => id === role) >= NEEDS[capability];
