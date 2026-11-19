// The access form (components/AccessFields.astro): greys out the choices that do not apply to the
// kind of user picked, and keeps the "Saved as" line up to date. The form works without this
// script; the server checks what is sent either way.
import { choosesByReform, isKind, isLevel, levelsFor, summarise, summaryKey, type AccessChoice, type Kind, type Level } from '../lib/admin/access-choice';

function setUp(root: HTMLElement): void {
  const reforms: string[] = JSON.parse(root.dataset['reforms'] ?? '[]');
  const templates: Record<string, string> = JSON.parse(root.dataset['templates'] ?? '{}');
  const grid = root.querySelector<HTMLFieldSetElement>('[data-by-reform]');
  const savedAs = root.querySelector<HTMLElement>('[data-saved-as]');
  const kinds = [...root.querySelectorAll<HTMLInputElement>('input[name="kind"]')];
  const levelInputs = (reform: string) => [...root.querySelectorAll<HTMLInputElement>(`input[name="access_${reform}"]`)];

  const kind = (): Kind => {
    const value = kinds.find((k) => k.checked)?.value ?? '';
    return isKind(value) ? value : 'staff';
  };

  function refresh(kindChanged: boolean): void {
    const chosen = kind();
    const allowed = levelsFor(chosen);
    const byReform = choosesByReform(chosen);
    if (grid) grid.disabled = !byReform;
    const choice: AccessChoice = { kind: chosen, levels: {} };
    for (const reform of reforms) {
      const inputs = levelInputs(reform);
      let level: Level = 'none';
      for (const input of inputs) {
        if (input.checked && isLevel(input.value)) level = input.value;
      }
      if (byReform) {
        // Moving to an institution starts from "No access": what they see is chosen on purpose.
        // Programme staff read every reform, so their lowest choice is "View only".
        if (kindChanged && chosen === 'institution') level = 'none';
        if (!allowed.includes(level)) level = chosen === 'staff' ? 'view' : 'none';
        for (const input of inputs) {
          input.disabled = !allowed.includes(input.value as Level);
          input.checked = input.value === level;
        }
      }
      choice.levels[reform] = level;
    }
    if (savedAs) {
      const s = summarise(choice, reforms);
      const template = templates[summaryKey(s)] ?? '';
      savedAs.textContent = template.replace('{view}', s.view.join(', ')).replace('{edit}', s.edit.join(', ')).replace('{approve}', s.approve.join(', '));
    }
  }

  root.addEventListener('change', (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement) refresh(target.name === 'kind');
  });
  refresh(false);
}

for (const root of document.querySelectorAll<HTMLElement>('[data-access-form]')) setUp(root);
