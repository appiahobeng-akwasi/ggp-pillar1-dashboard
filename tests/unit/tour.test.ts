// The getting-started tour (decision 174): each role sees the steps for what it can do, every
// step has its words in English and French, and every picture and file it points to exists.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { t } from '../../src/i18n';
import { currentStep, GUIDE_FILES, isTourState, TOUR_VIDEO, tourSteps, trainingAssetHref } from '../../src/lib/tour';

const ROOT = join(import.meta.dirname, '..', '..');
const ids = (role: string) => tourSteps(role).map((s) => s.id);

describe('the steps of the tour', () => {
  it('starts with the welcome and ends with the user guide, for everyone', () => {
    for (const role of ['super_admin', 'programme_admin', 'reform_lead', 'contributor', 'merl_officer', 'viewer_internal', 'viewer_counterpart']) {
      const steps = ids(role);
      expect(steps[0]).toBe('welcome');
      expect(steps.at(-1)).toBe('finish');
      // The home page comes straight after the welcome (decisions 193 and 200).
      expect(steps[1]).toBe('home');
    }
  });

  it('shows sending and approving only to those who can', () => {
    expect(ids('contributor')).toEqual(expect.arrayContaining(['update', 'evidence', 'gantt_review']));
    expect(ids('contributor')).not.toContain('approvals');
    expect(ids('reform_lead')).toEqual(expect.arrayContaining(['update', 'approvals']));
    for (const step of ['update', 'evidence', 'gantt_review']) expect(ids('viewer_internal')).not.toContain(step);
    expect(ids('viewer_internal')).not.toContain('approvals');
    expect(ids('viewer_counterpart')).toEqual(['welcome', 'home', 'layout', 'executive', 'pathway', 'gantt', 'risks', 'decisions', 'notices', 'install', 'finish']);
  });

  it('opens the step named in the address, or the first', () => {
    const steps = tourSteps('contributor');
    expect(currentStep(steps, 'risks').step.id).toBe('risks');
    expect(currentStep(steps, 'approvals').step.id).toBe('welcome');
    expect(currentStep(steps, null).index).toBe(0);
  });

  it('remembers only "done" or "later"', () => {
    expect(isTourState('done')).toBe(true);
    expect(isTourState('later')).toBe(true);
    expect(isTourState('yes')).toBe(false);
  });
});

describe('what the tour shows', () => {
  it('has every step in English and French', () => {
    for (const step of tourSteps('programme_admin')) {
      for (const lang of ['en', 'fr'] as const) {
        expect(t(lang, step.title).length).toBeGreaterThan(3);
        expect(t(lang, step.body).length).toBeGreaterThan(20);
      }
    }
  });

  it('has a picture for every step that needs one, in both languages', () => {
    for (const step of tourSteps('programme_admin')) {
      if (!step.shot) continue;
      for (const lang of ['en', 'fr']) expect(existsSync(join(ROOT, 'public', 'tour', lang, `${step.shot}.jpg`)), `${lang}/${step.shot}`).toBe(true);
    }
  });

  it('has the video, its captions and poster, and the user guide, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      for (const file of [TOUR_VIDEO[lang].video, TOUR_VIDEO[lang].captions, TOUR_VIDEO[lang].poster, GUIDE_FILES[lang]]) {
        expect(existsSync(join(ROOT, 'public', file)), file).toBe(true);
      }
      expect(readFileSync(join(ROOT, 'public', TOUR_VIDEO[lang].captions), 'utf8').startsWith('WEBVTT')).toBe(true);
    }
  });

  it('the narrated video has the home page, after the welcome, in its captions in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      const captions = readFileSync(join(ROOT, 'public', TOUR_VIDEO[lang].captions), 'utf8');
      const home = captions.indexOf(t(lang, 'tour.home_title'));
      expect(home, lang).toBeGreaterThan(0);
      expect(home, lang).toBeLessThan(captions.indexOf(t(lang, 'tour.layout_title')));
    }
  });

  it('uses the published edition to refresh cached training downloads and pictures', () => {
    const edition = JSON.parse(readFileSync(join(ROOT, 'src', 'lib', 'guide-edition.json'), 'utf8')) as { date: string };
    for (const file of [GUIDE_FILES.en, TOUR_VIDEO.fr.video, TOUR_VIDEO.en.captions, '/tour/fr/home.jpg']) {
      expect(trainingAssetHref(file)).toBe(`${file}?v=${edition.date}`);
    }
  });

  it('records the guide edition with the real file sizes', () => {
    const edition = JSON.parse(readFileSync(join(ROOT, 'src', 'lib', 'guide-edition.json'), 'utf8')) as { date: string; en: number; fr: number };
    expect(edition.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const lang of ['en', 'fr'] as const) expect(edition[lang]).toBe(readFileSync(join(ROOT, 'public', GUIDE_FILES[lang])).length);
  });
});
