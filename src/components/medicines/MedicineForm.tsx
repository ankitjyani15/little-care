import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { LocalDate, MedicineEditorData, MedicineInput, Recurrence, Weekday } from '../../types/medicine.types';
import { MAX_TIMES, validateMedicine, type MedicineErrors } from '../../features/medicines/medicineValidation';
import { formatReminderTime } from '../../utils/displayDate';
import { IconButton } from '../ui/IconButton';
import { Sheet } from '../ui/Sheet';

const weekdays: { day: Weekday; short: string; label: string }[] = [
  { day: 1, short: 'Mon', label: 'Monday' }, { day: 2, short: 'Tue', label: 'Tuesday' }, { day: 3, short: 'Wed', label: 'Wednesday' },
  { day: 4, short: 'Thu', label: 'Thursday' }, { day: 5, short: 'Fri', label: 'Friday' }, { day: 6, short: 'Sat', label: 'Saturday' }, { day: 7, short: 'Sun', label: 'Sunday' },
];

export function MedicineForm({ existing, today, onClose, onSave }: { existing?: MedicineEditorData; today: LocalDate; onClose: () => void; onSave: (input: MedicineInput) => Promise<void> }) {
  const [name, setName] = useState(existing?.name ?? '');
  const [times, setTimes] = useState<string[]>(existing?.times ?? ['']);
  const [repeat, setRepeat] = useState<Recurrence['type']>(existing?.recurrence.type ?? 'daily');
  const [days, setDays] = useState<readonly Weekday[]>(existing?.recurrence.type === 'weekdays' ? existing.recurrence.days : []);
  const [date, setDate] = useState(existing?.recurrence.type === 'once' ? existing.recurrence.date : today);
  const [errors, setErrors] = useState<MedicineErrors>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const recurrence: Recurrence = repeat === 'daily' ? { type: 'daily' } : repeat === 'weekdays' ? { type: 'weekdays', days: [...days].sort() } : { type: 'once', date };
    const input = { name, times, recurrence };
    const validation = validateMedicine(input, today);
    setErrors(validation);
    setFailure('');
    if (Object.keys(validation).length) {
      const selector = validation.name ? '#medicine-name' : validation.times ? '.time-input' : validation.recurrence ? '.day-option input' : '#scheduled-date';
      event.currentTarget.querySelector<HTMLInputElement>(selector)?.focus();
      return;
    }
    setSaving(true);
    try { await onSave(input); } catch (error) { setFailure(error instanceof Error ? error.message : 'Could not save your medicine. Please try again.'); setSaving(false); }
  };

  return (
    <Sheet title={existing ? 'Edit medicine' : 'Add a medicine'} onClose={() => { if (!saving) onClose(); }}>
      <form className="medicine-form" noValidate onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor="medicine-name">Medicine name</label>
          <input autoFocus id="medicine-name" className="field-input" placeholder="Enter medicine name" value={name} maxLength={100} required aria-invalid={!!errors.name} aria-describedby={errors.name ? 'name-error' : undefined} onChange={(event) => { setName(event.target.value); setErrors((current) => ({ ...current, name: undefined })); }} />
          {errors.name && <p className="field-error" id="name-error">{errors.name}</p>}
        </div>
        <fieldset className="form-field">
          <legend>Reminder time</legend>
          <div className="time-fields">
            {times.map((time, index) => <div className="time-row" key={index}>
              <label className={`time-input-wrap ${time ? 'time-input-wrap--filled' : ''}`}><span className="sr-only">{index === 0 ? 'Reminder time' : `Reminder time ${index + 1}`}</span><input className="time-input" type="time" value={time} required aria-invalid={!!errors.times} aria-describedby={errors.times ? 'times-error' : undefined} onChange={(event) => { setTimes((current) => current.map((value, i) => i === index ? event.target.value : value)); setErrors((current) => ({ ...current, times: undefined })); }} />{time && <span className="time-formatted" aria-hidden="true">{formatReminderTime(time)}</span>}</label>
              {index > 0 && <IconButton label={`Remove reminder time ${index + 1}`} variant="quiet" onClick={() => { setTimes((current) => current.filter((_, i) => i !== index)); setErrors((current) => ({ ...current, times: undefined })); }}><Trash2 size={18} aria-hidden="true" /></IconButton>}
            </div>)}
          </div>
          {errors.times && <p className="field-error" id="times-error">{errors.times}</p>}
          {times.length < MAX_TIMES && <button className="text-action" type="button" onClick={() => setTimes((current) => [...current, ''])}><Plus size={17} aria-hidden="true" /> Add another time</button>}
        </fieldset>
        <fieldset className="form-field">
          <legend>Repeat</legend>
          <div className="repeat-options">
            {([{ type: 'daily', label: 'Every day' }, { type: 'weekdays', label: 'Specific days' }, { type: 'once', label: 'Once' }] as const).map((option) => <label className={`repeat-option ${repeat === option.type ? 'repeat-option--selected' : ''}`} key={option.type}><input type="radio" name="repeat" value={option.type} checked={repeat === option.type} onChange={() => { setRepeat(option.type); setErrors((current) => ({ ...current, recurrence: undefined, date: undefined })); }} /><span>{option.label}</span></label>)}
          </div>
          {repeat === 'weekdays' && <div className="day-options" aria-label="Select weekdays">{weekdays.map((item) => <label className={`day-option ${days.includes(item.day) ? 'day-option--selected' : ''}`} key={item.day}><input type="checkbox" aria-label={item.label} checked={days.includes(item.day)} onChange={() => { setDays((current) => current.includes(item.day) ? current.filter((day) => day !== item.day) : [...current, item.day]); setErrors((current) => ({ ...current, recurrence: undefined })); }} /><span>{item.short}</span></label>)}</div>}
          {errors.recurrence && <p className="field-error" role="alert">{errors.recurrence}</p>}
          {repeat === 'once' && <div className="form-field once-date"><label htmlFor="scheduled-date">Date</label><input className="field-input" id="scheduled-date" type="date" min={today} value={date} required aria-invalid={!!errors.date} aria-describedby={errors.date ? 'date-error' : undefined} onChange={(event) => { setDate(event.target.value); setErrors((current) => ({ ...current, date: undefined })); }} />{errors.date && <p className="field-error" id="date-error">{errors.date}</p>}</div>}
        </fieldset>
        {existing && <p className="form-hint">Changes apply to future reminders. Past occurrences stay in your history.</p>}
        {failure && <p className="field-error" role="alert">{failure}</p>}
        <footer className="sheet-footer"><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : existing ? 'Save changes' : 'Save medicine'}</button></footer>
      </form>
    </Sheet>
  );
}
