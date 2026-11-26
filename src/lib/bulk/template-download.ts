// The template file people download. Which version is offered is one setting, `offered_version`
// in templates/template_manifest.v1.json; this file only knows where each version's file is.
import v110 from '../../../templates/Bulk_Upload_Template_v1.1.0.xlsx?url';
import v120 from '../../../templates/Bulk_Upload_Template_v1.2.0.xlsx?url';
// The same files as bytes, for the pre-filled template built on the server (decision 177).
import v110Inline from '../../../templates/Bulk_Upload_Template_v1.1.0.xlsx?inline';
import v120Inline from '../../../templates/Bulk_Upload_Template_v1.2.0.xlsx?inline';
import { offeredTemplate, type TemplateManifest } from '../gate/template';

const FILES: Record<string, string> = { '1.1.0': v110, '1.2.0': v120 };

/** The offered template: its version, the name to save it under, and its address. */
export function templateDownload(manifest?: TemplateManifest): { version: string; fileName: string; url: string } {
  const offered = offeredTemplate(manifest);
  const url = FILES[offered.version];
  if (url === undefined) throw new Error(`No template file is built for version ${offered.version}.`);
  return { ...offered, url };
}

const INLINE: Record<string, string> = { '1.1.0': v110Inline, '1.2.0': v120Inline };

/** The offered template's bytes, to build the pre-filled file from. */
export function templateBytes(manifest?: TemplateManifest): { version: string; bytes: Uint8Array } {
  const offered = offeredTemplate(manifest);
  const dataUrl = INLINE[offered.version];
  if (dataUrl === undefined) throw new Error(`No template file is built for version ${offered.version}.`);
  return { version: offered.version, bytes: new Uint8Array(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')) };
}
