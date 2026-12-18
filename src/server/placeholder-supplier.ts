/**
 * Name of the "unassigned" supplier that bulk-uploaded products sit under until the customer picks
 * a real one. It is stored as data, so it is renamed when the business language changes (see
 * updateSettings); a name the customer edited is left alone.
 */
export const PLACEHOLDER_SUPPLIER_NAME = { de: 'Nicht zugeordnet', en: 'Unassigned' } as const;
