import { getSetting } from '@/lib/settings/store';
import { Textarea } from '@/components/ui/Textarea';
import { saveSettingsAction } from './actions';

export default async function AdminSettings() {
  const values = {
    'about.rulesMarkdown':    await getSetting<string>('about.rulesMarkdown', ''),
    'about.scheduleMarkdown': await getSetting<string>('about.scheduleMarkdown', ''),
  };
  return (
    <>
      <h1>Settings</h1>
      <form action={saveSettingsAction} style={{ display: 'grid', gap: '0.75rem', maxWidth: 820 }}>
        <label>About — rules (Markdown)<Textarea name="about.rulesMarkdown" defaultValue={values['about.rulesMarkdown']} rows={8} /></label>
        <label>About — raid schedule (Markdown)<Textarea name="about.scheduleMarkdown" defaultValue={values['about.scheduleMarkdown']} rows={6} /></label>
        <button className="btn" type="submit">Save</button>
      </form>
    </>
  );
}
