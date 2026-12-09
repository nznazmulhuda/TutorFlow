import { appSchema, tableSchema, Model } from '@nozbe/watermelondb';

export const schema = appSchema({
  version: 1,
  tables: [
    tableSchema({ name: 'probe_events', columns: [{ name: 'label', type: 'string' }] }),
  ],
});

export class ProbeEvent extends Model {
  static table = 'probe_events';

  get label(): string {
    return String(this._getRaw('label'));
  }

  setLabel(label: string) {
    this._setRaw('label', label);
  }
}
