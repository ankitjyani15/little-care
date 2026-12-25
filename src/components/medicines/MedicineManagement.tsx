import { ChevronRight, Pill, Pencil, Trash2 } from 'lucide-react';
import type { MedicineEditorData } from '../../types/medicine.types';
import { formatReminderTime } from '../../utils/displayDate';
import { Sheet } from '../ui/Sheet';
import { useState } from 'react';

const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function recurrenceSummary(medicine: MedicineEditorData) {
  const recurrence = medicine.recurrence;
  return recurrence.type === 'daily' ? 'Every day' : recurrence.type === 'once' ? `Once · ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${recurrence.date}T00:00:00Z`))}` : [...recurrence.days].sort().map((day) => weekdayLabels[day - 1]).join(', ');
}

export function ManageMedicines({ medicines, onChoose, onAdd, onClose }: { medicines: MedicineEditorData[]; onChoose: (id: string) => void; onAdd: () => void; onClose: () => void }) {
  return <Sheet title="Manage medicines" onClose={onClose}><div className="manage-list">
    {medicines.length ? medicines.map((medicine) => <button className="manage-row" type="button" key={medicine.id} onClick={() => onChoose(medicine.id)}><span className="medicine-icon"><Pill size={20} aria-hidden="true" /></span><span className="manage-info"><strong>{medicine.name}</strong><span>{recurrenceSummary(medicine)} · {medicine.times.map(formatReminderTime).join(', ')}</span></span><ChevronRight size={20} aria-hidden="true" /></button>) : <p className="form-hint">You haven't added any medicines yet.</p>}
  </div><footer className="sheet-footer"><button className="primary-button" type="button" onClick={onAdd}>Add a medicine</button></footer></Sheet>;
}

export function MedicineActions({ medicine, onEdit, onDelete, onClose }: { medicine: MedicineEditorData; onEdit: () => void; onDelete: () => void; onClose: () => void }) {
  return <Sheet title={medicine.name} onClose={onClose}><div className="action-list"><button className="action-row" type="button" onClick={onEdit}><Pencil size={19} aria-hidden="true" /> Edit medicine</button><button className="action-row action-row--danger" type="button" onClick={onDelete}><Trash2 size={19} aria-hidden="true" /> Delete medicine</button></div></Sheet>;
}

export function DeleteMedicine({ medicine, onDelete, onClose }: { medicine: MedicineEditorData; onDelete: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Sheet title="Delete medicine?" onClose={() => { if (!busy) onClose(); }}><p className="delete-copy">Remove <strong>{medicine.name}</strong> from your schedule? Future reminders will be canceled, but your completed history will be kept.</p>{error && <p className="field-error" role="alert">{error}</p>}
    <footer className="delete-footer"><button className="secondary-button" type="button" disabled={busy} onClick={onClose}>Keep medicine</button><button className="danger-button" type="button" disabled={busy} onClick={async () => { setBusy(true); try { await onDelete(); } catch (error) { setError(error instanceof Error ? error.message : 'Could not delete medicine.'); setBusy(false); } }}>{busy ? 'Deleting…' : 'Delete'}</button></footer>
  </Sheet>;
}
