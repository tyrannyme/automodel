import { useState } from "react";
import type { PersonReview } from "@shared/person-reviews.ts";
import { assetUrl } from "./asset-url.ts";
import { CaptureLightbox } from "./capture-preview.tsx";
import { errorMessage } from "./error-message.ts";

const showWhole = (form: HTMLElement | null) => form?.scrollIntoView({ block: "nearest" });

/** Models an agent asks the person to judge: approve them, or say what to change. */
export function ReviewCard({
  packId,
  review,
  onOpenModel,
  onDecided,
}: {
  packId: string;
  review: PersonReview;
  onOpenModel(modelId: string): void;
  onDecided(): Promise<void>;
}) {
  const { models } = review;
  // Models left out of the decision keep waiting, picked again for the next one.
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [changing, setChanging] = useState(false);
  const [changes, setChanges] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const chosen = models.filter(({ modelId }) => !left.has(modelId));
  const sheets = models.flatMap(({ name, sheet }) => (sheet ? [{ path: sheet, label: name }] : []));
  async function decide(defects: string[]) {
    setBusy(true);
    setError(null);
    try {
      await window.catkit.decideReview(
        packId,
        review.id,
        chosen.map(({ modelId }) => modelId),
        defects,
      );
      setChanging(false);
      setChanges("");
      setLeft(new Set());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      await onDecided();
      setBusy(false);
    }
  }
  return (
    <article className="remark review-card" aria-label="Review waiting for you">
      <p className="remark-state">
        <span className="status-light" data-status="warn">
          Waits for your review
        </span>
        <span>{review.mode === "blockout" ? "Rough shape" : "Finished model"}</span>
      </p>
      {review.scope && <p className="review-scope">{review.scope}</p>}
      <ul className="review-models">
        {models.map(({ modelId, name, sheet, measured }) => (
          <li key={modelId}>
            {sheet && (
              <button
                type="button"
                className="review-sheet"
                aria-label={`See ${name} from every side`}
                onClick={() => setViewing(sheets.findIndex(({ path }) => path === sheet))}
              >
                <img src={assetUrl(packId, sheet)} alt="" loading="lazy" decoding="async" />
              </button>
            )}
            <span className="review-model-name">
              {models.length > 1 && (
                <input
                  type="checkbox"
                  aria-label={`Decide about ${name}`}
                  checked={!left.has(modelId)}
                  onChange={() =>
                    setLeft((current) => {
                      const next = new Set(current);
                      if (!next.delete(modelId)) next.add(modelId);
                      return next;
                    })
                  }
                />
              )}
              <button type="button" title={`Open ${name}`} onClick={() => onOpenModel(modelId)}>
                {name}
              </button>
            </span>
            {measured.map((finding) => (
              <p key={finding} className="review-measured">
                {finding}
              </p>
            ))}
          </li>
        ))}
      </ul>
      {error && (
        <p className="modal-error" role="alert">
          {error}
        </p>
      )}
      {changing ? (
        <form
          ref={showWhole}
          className="remark-reply review-changes"
          onSubmit={(event) => {
            event.preventDefault();
            if (changes.trim())
              void decide(
                changes
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean),
              );
          }}
        >
          <textarea
            autoFocus
            aria-label="What should change"
            placeholder="What should change? One thing per line."
            rows={3}
            maxLength={4000}
            value={changes}
            onChange={(event) => setChanges(event.target.value)}
          />
          <div className="remark-actions">
            <button type="button" className="small-button" onClick={() => setChanging(false)}>
              Cancel
            </button>
            <button
              type="submit"
              className="small-button primary-button"
              disabled={busy || !changes.trim() || !chosen.length}
            >
              Send back
            </button>
          </div>
        </form>
      ) : (
        <div className="remark-actions">
          <button
            type="button"
            className="small-button"
            disabled={busy || !chosen.length}
            onClick={() => setChanging(true)}
          >
            Send back…
          </button>
          <button
            type="button"
            className="small-button primary-button"
            disabled={busy || !chosen.length}
            onClick={() => void decide([])}
          >
            {busy
              ? "Saving…"
              : chosen.length === models.length
                ? "Approve"
                : `Approve ${chosen.length} of ${models.length}`}
          </button>
        </div>
      )}
      {viewing !== null && (
        <CaptureLightbox
          packId={packId}
          items={sheets}
          initialIndex={viewing}
          onClose={() => setViewing(null)}
        />
      )}
    </article>
  );
}
