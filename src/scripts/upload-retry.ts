// When a resumable upload should try again. A dropped connection is worth waiting for; a refusal
// (the file is too big, or not allowed) will be refused again, and a clash over how much of the
// file has arrived is tried a few times, not for ever. Shared by the update card and bulk upload.

export const MAX_CLASHES = 3;

/** HTTP status of a failed upload request, or 0 when the request never got an answer. */
export type FailedStatus = number;

/** Returns the rule for one upload: call it with each failure's status. */
export function retryRule(): (status: FailedStatus) => boolean {
  let clashes = 0;
  return (status) => {
    // 409 and 423: the server and the browser disagree on where the upload had got to, or the
    // upload is locked by a request still finishing. Usually settled by asking again.
    if (status === 409 || status === 423) {
      clashes += 1;
      return clashes <= MAX_CLASHES;
    }
    if (status >= 400 && status < 500) return false;
    return true;
  };
}

/** Too large to send at all: said before a byte leaves the device. */
export function tooLarge(bytes: number, limit: number): boolean {
  return bytes > limit;
}
