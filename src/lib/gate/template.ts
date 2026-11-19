// The bulk upload template in its versions. templates/template_manifest.v1.json is the one
// description: the sheets and columns of the newest version, and the columns each version added.
// A column is only ever added at the end of a sheet (decision 114; the Revised Scope of Work,
// section 16: "existing worksheet names and headings must not be changed"), so an earlier version
// is the newest one without the columns added since, and a column keeps its letter for good.
import manifest from '../../../templates/template_manifest.v1.json';

export type TemplateManifest = {
  version: string;
  offered_version: string;
  accepted_versions: readonly string[];
  sheets: Record<string, readonly string[]>;
  columns_added: Record<string, Record<string, readonly string[]>>;
};

const MANIFEST: TemplateManifest = manifest;

/** The newest version: every sheet with all its columns. */
export const TEMPLATE_SHEETS: Record<string, readonly string[]> = MANIFEST.sheets;
/** Versions an upload may use (rule F03): the current one and the one before. */
export const ACCEPTED_TEMPLATE_VERSIONS: readonly string[] = MANIFEST.accepted_versions;

/** 1 if a is the later version, -1 if b is, 0 if they are the same. */
function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number)) as [number[], number[]];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1;
  return 0;
}

/** A sheet's columns in one version of the template; null for a sheet or a version the manifest does not have. */
export function templateColumns(sheet: string, version: string, doc: TemplateManifest = MANIFEST): readonly string[] | null {
  const newest = Object.hasOwn(doc.sheets, sheet) ? doc.sheets[sheet] : undefined;
  if (newest === undefined || !doc.accepted_versions.includes(version)) return null;
  const later = new Set(
    Object.entries(doc.columns_added)
      .filter(([added]) => compareVersions(added, version) > 0)
      .flatMap(([, sheets]) => sheets[sheet] ?? []),
  );
  return newest.filter((column) => !later.has(column));
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value, i) => value === b[i]);

/**
 * The headings a sheet of an uploaded file must have (rule F05). A workbook says which version it
 * is on its README sheet, so it must have that version's headings exactly. A CSV says nothing, and
 * neither does a workbook whose version is not accepted (rule F03 refuses that one): for these,
 * the headings of whichever accepted version they match, or the newest when they match none.
 */
export function expectedColumns(sheet: string, headers: readonly string[], version: string | null): readonly string[] | null {
  if (!Object.hasOwn(TEMPLATE_SHEETS, sheet)) return null;
  const stated = version === null ? null : templateColumns(sheet, version);
  if (stated !== null) return stated;
  for (const accepted of ACCEPTED_TEMPLATE_VERSIONS) {
    const columns = templateColumns(sheet, accepted);
    if (columns !== null && sameList(columns, headers)) return columns;
  }
  return TEMPLATE_SHEETS[sheet] ?? null;
}

/** The template sheet a CSV's headings belong to, in any accepted version; null if none. */
export function sheetWithHeadings(headers: readonly string[]): string | null {
  for (const sheet of Object.keys(TEMPLATE_SHEETS)) {
    if (ACCEPTED_TEMPLATE_VERSIONS.some((version) => sameList(templateColumns(sheet, version) ?? [], headers))) return sheet;
  }
  return null;
}

/**
 * The template the dashboard gives people to download: `offered_version` in the manifest, and
 * nowhere else. It must be a version uploads accept, or people would download a file that is
 * then refused.
 */
export function offeredTemplate(doc: TemplateManifest = MANIFEST): { version: string; fileName: string } {
  if (!doc.accepted_versions.includes(doc.offered_version)) {
    throw new Error(`Template ${doc.offered_version} is offered for download but is not an accepted version (${doc.accepted_versions.join(', ')}).`);
  }
  return { version: doc.offered_version, fileName: `Bulk_Upload_Template_v${doc.offered_version}.xlsx` };
}
