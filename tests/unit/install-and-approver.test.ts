// Installing the dashboard as an app (decision 169) and choosing who approves (decision 168).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../../scripts/lib/db';
import en from '../../src/i18n/en.json';
import fr from '../../src/i18n/fr.json';
import { bulkApproverProbes, checkApproverChoice, readApproverChoice, rowReporters, sentLink, type ApproverCandidate } from '../../src/lib/approvers';
import { MANIFEST_PATH, manifestJson, OFFLINE_PATH, offlineHtml, SERVICE_WORKER_PATH, serviceWorkerJs } from '../../src/lib/install/app-files';

const pngSize = (file: string) => {
  const png = readFileSync(join(ROOT, 'public', file));
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

describe('installing the dashboard as an app', () => {
  it('the files in public/ are up to date with the catalogues (run npm run build:app-files)', () => {
    expect(readFileSync(join(ROOT, MANIFEST_PATH), 'utf8')).toBe(manifestJson());
    expect(readFileSync(join(ROOT, OFFLINE_PATH), 'utf8')).toBe(offlineHtml());
    expect(readFileSync(join(ROOT, SERVICE_WORKER_PATH), 'utf8')).toBe(serviceWorkerJs());
  });

  it('the manifest has what browsers ask for to offer "Install", with icons that exist at their stated size', () => {
    const manifest = JSON.parse(manifestJson()) as { name: string; short_name: string; start_url: string; display: string; icons: { src: string; sizes: string; purpose: string }[] };
    expect(manifest.name).toBe(en.app.name);
    expect(manifest.short_name).toBe(en.app.short_name);
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      const [w, h] = pngSize(icon.src.replace(/^\//, ''));
      expect(`${w}x${h}`, icon.src).toBe(icon.sizes);
    }
  });

  it('the offline page is in English and French, with no placeholders left', () => {
    const html = offlineHtml();
    expect(html).toContain(en.install.offline_title);
    expect(html).toContain(fr.install.offline_title);
    expect(html).toContain('lang="fr"');
    expect(html).not.toMatch(/[{}]{2}|undefined/);
  });

  it('the service worker keeps only the offline page and touches only page loads', () => {
    const sw = serviceWorkerJs();
    expect(sw).toContain("request.mode !== 'navigate'");
    expect(sw).toContain("request.method !== 'GET'");
    // Nothing a page loads is ever put in the cache: the only cache write is the offline page.
    expect(sw.match(/cache\.(add|put|addAll)\(/g)).toEqual(['cache.add(']);
    expect(sw).toContain('cache.add(OFFLINE)');
  });
});

describe('choosing who approves', () => {
  const marie: ApproverCandidate = { userId: '11111111-1111-4111-8111-111111111111', name: 'Marie', role: 'reform_lead', institution: 'BCC' };
  const paul: ApproverCandidate = { userId: '22222222-2222-4222-8222-222222222222', name: 'Paul', role: 'programme_admin', institution: null };
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return data;
  };

  it('reads the choice, and ignores anything that is not an account ID', () => {
    expect(readApproverChoice(form({ approver_id: ` ${marie.userId} ` }))).toBe(marie.userId);
    expect(readApproverChoice(form({ approver_id: 'everyone' }))).toBeNull();
    expect(readApproverChoice(form({}))).toBeUndefined();
  });

  it('asks for a choice when there is someone to choose, and refuses someone not on the list', () => {
    expect(checkApproverChoice(null, [marie, paul])).toBe('approver_missing');
    expect(checkApproverChoice(marie.userId, [marie, paul])).toBeNull();
    expect(checkApproverChoice('33333333-3333-4333-8333-333333333333', [marie, paul])).toBe('approver_not_allowed');
  });

  it('needs no choice when nobody can be chosen, or the form has no list: it goes to every eligible approver, as before', () => {
    expect(checkApproverChoice(null, [])).toBeNull();
    expect(checkApproverChoice(undefined, [marie, paul])).toBeNull();
  });

  it('the page after sending is told what was sent and to whom', () => {
    expect(sentLink('/items/milestone/MS-002', marie.userId)).toBe(`/items/milestone/MS-002?sent=1&to=${marie.userId}`);
    expect(sentLink('/pathway?reform=RA1', null, 'milestone')).toBe('/pathway?reform=RA1&sent=milestone');
    expect(sentLink('/governance', paul.userId, 'decision', { tab: 'decisions' })).toBe(`/governance?sent=decision&to=${paul.userId}&tab=decisions`);
  });

  it('every message about the choice exists in English and French', () => {
    for (const key of Object.keys(en.approver)) expect(fr.approver[key as keyof typeof fr.approver], key).toBeTruthy();
    expect(Object.keys(fr.approver).sort()).toEqual(Object.keys(en.approver).sort());
    expect(en.approver.sent_to).toContain('{name}');
    expect(fr.approver.sent_to).toContain('{name}');
  });
});

describe('Send to on a bulk upload (decision 181)', () => {
  it('lists the people the rows were reported by, once each, so they are not offered as approver', () => {
    const a = '11111111-2222-3333-4444-555555555555';
    const b = '66666666-7777-8888-9999-000000000000';
    expect(rowReporters([{ on_behalf_of_person_id: a }, { on_behalf_of_person_id: a }, { on_behalf_of_person_id: b }, {}, { on_behalf_of_person_id: 'not-a-person' }])).toEqual([a, b]);
    expect(rowReporters([{ entity: 'workstream' }])).toEqual([]);
  });

  it('asks who may approve something for each reform, and indicator values', () => {
    expect(bulkApproverProbes(['RA1', 'RA2'])).toEqual([
      [{ entity: 'workstream', op: 'create', fields: { reform_id: 'RA1' } }],
      [{ entity: 'workstream', op: 'create', fields: { reform_id: 'RA2' } }],
      [{ entity: 'indicator_value', op: 'create', fields: {} }],
    ]);
  });
});
