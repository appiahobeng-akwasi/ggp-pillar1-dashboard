import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import * as XLSX from 'xlsx';
import { SAMPLE_ROWS, workplanWorkbook } from '../support/workplan';
import { workbook } from '../support/workbooks';
import { createAccount, query, signIn } from './helpers';

const FILE_LABEL = 'Work plan file (.xlsx)';
const DELIVERABLE_LABEL = 'Deliverable for rows with an empty Livrable column';
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DELIVERABLE_ID = 'DL-RA3-001';

test('bulk upload links to the work plan converter', async ({ page }) => {
  await signIn(page, await createAccount('workplan-link', { role: 'merl_officer' }));
  await page.goto('/uploads/new');
  const link = page.getByRole('link', { name: 'Have a work plan in the programme\'s Excel format? Convert it into an upload file first.' });
  await expect(link).toHaveAttribute('href', '/uploads/workplan');
  await link.click();
  await expect(page.getByRole('heading', { name: 'Convert a work plan' })).toBeVisible();
  await expect(page.getByLabel(DELIVERABLE_LABEL)).toHaveValue('');
});

test('a person who may not bulk upload cannot open the converter', async ({ page }) => {
  await signIn(page, await createAccount('workplan-viewer', { role: 'viewer_internal' }));
  const response = await page.goto('/uploads/workplan');
  expect(response?.status()).toBe(403);
  await expect(page.getByText('Bulk upload is for programme administrators', { exact: false })).toBeVisible();
  await expect(page.getByLabel(FILE_LABEL)).toHaveCount(0);
});

test('a workbook without Calendrier is refused and the deliverable choice is kept', async ({ page }) => {
  await signIn(page, await createAccount('workplan-invalid', { role: 'merl_officer' }));
  await page.goto('/uploads/workplan');
  await page.getByLabel(DELIVERABLE_LABEL).selectOption(DELIVERABLE_ID);
  await page.getByLabel(FILE_LABEL).setInputFiles({ name: 'bulk-template.xlsx', mimeType: XLSX_TYPE, buffer: workbook({ sheets: {} }) });
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('This file has no Calendrier sheet with the work plan headings');
  await expect(page.getByLabel(DELIVERABLE_LABEL)).toHaveValue(DELIVERABLE_ID);
});

test('converting downloads activities and milestones without changing the dashboard', async ({ page }) => {
  const uploader = await createAccount('workplan-convert', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  const existingName = 'Draft priority fisheries standards package';
  const existingId = 'AC-RA3-0002';
  const dashboardItems = () => query(
    `select object_type, object_id, name, progress_pct, updated_at from v_delivery_items
       where name = any($1::text[]) order by object_type, object_id`,
    [SAMPLE_ROWS.flatMap(({ activity }) => activity ? [activity] : [])],
  );
  const before = await dashboardItems();
  expect(before).toMatchObject([{ object_type: 'activity', object_id: existingId, name: existingName }]);

  await signIn(page, uploader);
  await page.goto('/uploads/workplan');
  await page.getByLabel(DELIVERABLE_LABEL).selectOption(DELIVERABLE_ID);
  await page.getByLabel(FILE_LABEL).setInputFiles({ name: 'work-plan.xlsx', mimeType: XLSX_TYPE, buffer: workplanWorkbook() });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Convert', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/i);
  const book = XLSX.read(await readFile(await download.path()), { type: 'buffer' });
  expect(book.SheetNames).toEqual(expect.arrayContaining(['Activities', 'Milestones', 'Work_plan_check']));

  const activities = XLSX.utils.sheet_to_json<{ activity_id: string; name: string; deliverable_id: string; progress_pct: number }>(book.Sheets['Activities']!);
  expect(activities.find(({ name }) => name === 'Revue documentaire (test)')).toMatchObject({ deliverable_id: DELIVERABLE_ID, progress_pct: 50 });
  expect(activities.find(({ name }) => name === existingName)).toMatchObject({ activity_id: existingId, deliverable_id: DELIVERABLE_ID });

  const milestones = XLSX.utils.sheet_to_json<{ name: string; deliverable_id: string; planned_date: string | number }>(book.Sheets['Milestones']!);
  const milestone = milestones.find(({ name }) => name === 'Atelier de validation (test)');
  expect(milestone).toMatchObject({ deliverable_id: DELIVERABLE_ID });
  const date = milestone?.planned_date;
  expect(typeof date === 'number' ? XLSX.SSF.format('yyyy-mm-dd', date) : date).toBe('2027-02-15');

  expect(await dashboardItems()).toEqual(before);
  expect(await query('select 1 from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1', [uploader])).toEqual([]);
});
