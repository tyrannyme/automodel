import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  Box,
  Check,
  ClipboardCopy,
  Expand,
  MessageSquareQuote,
  PenLine,
  Trash2,
  X,
} from "@/icons.tsx";
import type { PersonReview } from "@shared/person-reviews.ts";
import { thePerson, type NewRemark, type Remark, type RemarkState } from "@shared/remarks.ts";
import { shareUnchanged } from "@shared/share-unchanged.ts";
import { assetUrl } from "./asset-url.ts";
import { CaptureLightbox } from "./capture-preview.tsx";
import { coalesced } from "./coalesced.ts";
import { errorMessage } from "./error-message.ts";
import { ReviewCard } from "./review-card.tsx";
import "./remarks-panel.css";

export type RemarkPick = NonNullable<NewRemark["picks"]>[number];

const setupCommand = "catkit setup claude";
/** Remarks listed at first, and added by each "Show more". */
const pageSize = 30;
const stateLabels: Record<RemarkState, string> = {
  waiting: "Waiting",
  answered: "Answered",
  done: "Done",
};
const stateLights: Record<RemarkState, string> = { waiting: "warn", answered: "ready", done: "" };

const when = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const at = (iso: string) => when.format(new Date(iso));
/** "shell" is what the engine calls an agent that gave no name. */
const agentName = (name: string) => (name === "shell" ? "Your agent" : name);

// What was typed and not sent, so switching packs doesn't lose it.
const unsent = new Map<string, string>();

/** The pack's remarks and the reviews that wait for the person, read again when the pack changes. */
function useRemarks(packId: string) {
  const [remarks, setRemarks] = useState<Remark[] | null>(null);
  const [reviews, setReviews] = useState<PersonReview[]>([]);
  const [error, setError] = useState<string | null>(null);
  const reload = useMemo(
    () =>
      coalesced(async () => {
        try {
          const [nextRemarks, nextReviews] = await Promise.all([
            window.catkit.remarks(packId),
            window.catkit.personReviews(packId),
          ]);
          setRemarks((current) => (current ? shareUnchanged(current, nextRemarks) : nextRemarks));
          setReviews((current) => shareUnchanged(current, nextReviews));
          setError(null);
        } catch (cause) {
          setError(errorMessage(cause));
        }
      }),
    [packId],
  );
  useEffect(() => {
    void reload();
    return window.catkit.onPackChanged((changed, tool) => {
      if (changed === packId && tool !== "delete_pack") void reload();
    });
  }, [packId, reload]);
  return { remarks, reviews, error, reload };
}

/** What the person says about the pack, and what agents answer. */
export function RemarksPanel({
  packId,
  field,
  picks,
  picked,
  marks,
  onClearPicks,
  onMark,
  onDiscardMarks,
  onSend,
  onShow,
  onOpenModel,
}: {
  packId: string;
  /** Where a remark is written, for "Send to agent" to focus. */
  field: RefObject<HTMLTextAreaElement | null>;
  /** The models or copies that go along with the next remark. */
  picks: RemarkPick[];
  /** How many are selected, which may be more than a remark takes. */
  picked: number;
  /** How many marks are on the view, or null when it isn't being drawn on. */
  marks: number | null;
  onClearPicks(): void;
  onMark(): void;
  onDiscardMarks(): void;
  /** Sends the words with the marks and picks. */
  onSend(text: string): Promise<void>;
  /** Shows the scene or model of a remark as it was seen. */
  onShow(view: NonNullable<Remark["view"]>): void;
  onOpenModel(modelId: string): void;
}) {
  const { remarks, reviews, error, reload } = useRemarks(packId);
  const [shown, setShown] = useState(pageSize);
  const [doneShown, setDoneShown] = useState(false);
  const [viewing, setViewing] = useState<Remark | null>(null);
  const show = useRef(onShow);
  show.current = onShow;
  // One object for the panel's lifetime, so a row renders again only when its remark changes.
  const actions = useMemo<RowActions>(
    () => ({
      show: (view) => show.current(view),
      enlarge: setViewing,
      async answer(id, text, state) {
        await window.catkit.answerRemark(packId, id, text, state);
        await reload();
      },
      async remove(id) {
        await window.catkit.deleteRemark(packId, id);
        await reload();
      },
    }),
    [packId, reload],
  );
  const { open, done } = useMemo(() => {
    const newest = [...(remarks ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return {
      open: newest.filter(({ state }) => state !== "done"),
      done: newest.filter(({ state }) => state === "done"),
    };
  }, [remarks]);
  const listed = doneShown ? [...open, ...done] : open;
  const answered = open.filter(({ state }) => state === "answered").length;
  return (
    <section
      className="remarks-panel"
      aria-label="Remarks"
      data-panel-region="remarks"
      tabIndex={-1}
    >
      <header className="remarks-head">
        <h2>Remarks</h2>
        {open.length > 0 && (
          <span role="status">
            {[
              open.length > answered && `${open.length - answered} waiting`,
              answered && `${answered} answered`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      </header>
      <RemarkForm
        key={packId}
        packId={packId}
        field={field}
        picks={picks}
        picked={picked}
        marks={marks}
        onClearPicks={onClearPicks}
        onMark={onMark}
        onDiscardMarks={onDiscardMarks}
        onSend={async (text) => {
          await onSend(text);
          await reload();
        }}
      />
      {error && (
        <p className="modal-error" role="alert">
          {error}
        </p>
      )}
      <div className="remarks-list">
        {reviews.map((review) => (
          <ReviewCard
            key={review.id}
            packId={packId}
            review={review}
            onOpenModel={onOpenModel}
            onDecided={reload}
          />
        ))}
        {remarks && !remarks.length && !reviews.length && <Connect />}
        {listed.slice(0, shown).map((remark) => (
          <RemarkRow key={remark.id} packId={packId} remark={remark} actions={actions} />
        ))}
        <div className="remarks-more">
          {listed.length > shown && (
            <button
              type="button"
              className="small-button"
              onClick={() => setShown((count) => count + pageSize)}
            >
              Show {Math.min(pageSize, listed.length - shown)} more
            </button>
          )}
          {done.length > 0 && (
            <button
              type="button"
              className="small-button"
              aria-pressed={doneShown}
              onClick={() => setDoneShown(!doneShown)}
            >
              {doneShown ? "Hide" : "Show"} {done.length} done
            </button>
          )}
        </div>
      </div>
      {viewing && (
        <CaptureLightbox
          packId={packId}
          items={[{ path: pictureOf(viewing), label: viewing.text || "Marked view" }]}
          initialIndex={0}
          onClose={() => setViewing(null)}
        />
      )}
    </section>
  );
}

const pictureOf = ({ id }: Remark) => `remarks/${id}.png`;

/** Enter sends and Shift+Enter adds a line, in every field of the panel. */
function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

function RemarkForm({
  packId,
  field,
  picks,
  picked,
  marks,
  onClearPicks,
  onMark,
  onDiscardMarks,
  onSend,
}: Pick<
  Parameters<typeof RemarksPanel>[0],
  | "packId"
  | "field"
  | "picks"
  | "picked"
  | "marks"
  | "onClearPicks"
  | "onMark"
  | "onDiscardMarks"
  | "onSend"
>) {
  const [text, setText] = useState(() => unsent.get(packId) ?? "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = (next: string) => {
    unsent.set(packId, next);
    setText(next);
  };
  const ready = !sending && (text.trim() !== "" || !!marks);
  async function send() {
    if (!ready) return;
    setSending(true);
    setError(null);
    try {
      await onSend(text.trim());
      write("");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSending(false);
    }
  }
  return (
    <form
      className="remark-form"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <textarea
        ref={field}
        aria-label="Remark"
        placeholder="Say what should change…"
        rows={3}
        maxLength={4000}
        value={text}
        onChange={(event) => write(event.target.value)}
        onKeyDown={sendOnEnter}
      />
      {(picks.length > 0 || marks !== null) && (
        <div className="remark-chips">
          {picks.length > 0 && (
            <Chip onRemove={onClearPicks} remove="Leave the selection out">
              <Box size={13} aria-hidden="true" /> {picksLabel(picks)}
              {picked > picks.length && ` (the first ${picks.length} of ${picked})`}
            </Chip>
          )}
          {marks !== null && (
            <Chip onRemove={onDiscardMarks} remove="Discard the marks">
              <PenLine size={13} aria-hidden="true" />{" "}
              {marks
                ? `${marks} ${marks === 1 ? "mark" : "marks"} on this view`
                : "Draw on the view"}
            </Chip>
          )}
        </div>
      )}
      {error && (
        <p className="modal-error" role="alert">
          {error}
        </p>
      )}
      <div className="remark-form-actions">
        {marks === null && (
          <button type="button" className="small-button" onClick={onMark}>
            <PenLine size={14} aria-hidden="true" /> Draw on the view
          </button>
        )}
        <button type="submit" className="small-button primary-button" disabled={!ready}>
          {sending ? "Sending…" : "Send"}
        </button>
      </div>
    </form>
  );
}

function Chip({
  children,
  remove,
  onRemove,
}: {
  children: React.ReactNode;
  remove: string;
  onRemove(): void;
}) {
  return (
    <span className="remark-chip">
      <span>{children}</span>
      <button type="button" aria-label={remove} title={remove} onClick={onRemove}>
        <X size={12} aria-hidden="true" />
      </button>
    </span>
  );
}

/** "Barrel", "Barrel ×3" or "Barrel, Crate and 4 more". */
export function picksLabel(picks: readonly RemarkPick[]): string {
  const names = new Map<string, { name: string; count: number }>();
  for (const { modelId, model } of picks) {
    const entry = names.get(modelId);
    if (entry) entry.count += 1;
    else names.set(modelId, { name: model, count: 1 });
  }
  const all = [...names.values()].map(({ name, count }) =>
    count > 1 ? `${name} ×${count}` : name,
  );
  return all.length > 3
    ? `${all.slice(0, 2).join(", ")} and ${all.length - 2} more`
    : all.join(", ");
}

/** How the person's own agent gets here, while nothing has been said yet. */
function Connect() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="remarks-empty">
      <MessageSquareQuote size={22} aria-hidden="true" />
      <p>
        Your own agent reads what you say here and answers. To connect Claude Code, run this in your
        project folder:
      </p>
      <div className="remarks-command">
        <code>{setupCommand}</code>
        <button
          type="button"
          className="small-button"
          onClick={() =>
            void navigator.clipboard.writeText(setupCommand).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <ClipboardCopy size={14} aria-hidden="true" />
          )}
          <span role="status">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
    </div>
  );
}

type RowActions = {
  show(view: NonNullable<Remark["view"]>): void;
  enlarge(remark: Remark): void;
  answer(id: string, text: string | undefined, state?: RemarkState): Promise<void>;
  remove(id: string): Promise<void>;
};

const RemarkRow = memo(function RemarkRow({
  packId,
  remark,
  actions,
}: {
  packId: string;
  remark: Remark;
  actions: RowActions;
}) {
  const { id, state, view, picks, answers, readBy } = remark;
  const [reply, setReply] = useState("");
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, []);
  const about = view && (view.kind === "scene" ? view.scene : view.model);
  const marks = remark.marks.length;
  const words = remark.text || `${marks} ${marks === 1 ? "mark" : "marks"} on the view`;
  return (
    <article className="remark" data-state={state} aria-label={words}>
      <button
        type="button"
        className="remark-open"
        disabled={!view}
        title={about ? `Show ${about} as it was` : undefined}
        onClick={() => view && actions.show(view)}
      >
        {remark.picture && (
          <img src={assetUrl(packId, pictureOf(remark))} alt="" loading="lazy" decoding="async" />
        )}
        <span className="remark-words">{words}</span>
        {(about || picks.length > 0) && (
          <span className="remark-about">
            {[about, picks.length > 0 && picksLabel(picks)].filter(Boolean).join(" · ")}
          </span>
        )}
      </button>
      {remark.picture && (
        <button
          type="button"
          className="remark-enlarge"
          aria-label="See the picture larger"
          title="See the picture larger"
          onClick={() => actions.enlarge(remark)}
        >
          <Expand size={14} aria-hidden="true" />
        </button>
      )}
      <p className="remark-state">
        <span className="status-light" data-status={stateLights[state]}>
          {stateLabels[state]}
        </span>
        {state === "waiting" && (
          <span>
            {readBy ? `Read by ${agentName(readBy).replace(/^Your/, "your")}` : "Not read yet"}
          </span>
        )}
        <time dateTime={remark.createdAt}>{at(remark.createdAt)}</time>
      </p>
      {answers.length > 0 && (
        <ol className="remark-answers">
          {answers.map((answer, index) => (
            <li key={index} data-by={answer.by === thePerson ? "person" : "agent"}>
              <span>
                <strong>{answer.by === thePerson ? "You" : agentName(answer.by)}</strong>{" "}
                <time dateTime={answer.at}>{at(answer.at)}</time>
              </span>
              <p>{answer.text}</p>
            </li>
          ))}
        </ol>
      )}
      <form
        className="remark-reply"
        onSubmit={(event) => {
          event.preventDefault();
          if (reply.trim() && !busy)
            void run(async () => {
              await actions.answer(id, reply.trim());
              setReply("");
            });
        }}
      >
        <textarea
          aria-label="Write back"
          placeholder="Write back…"
          rows={1}
          maxLength={4000}
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          onKeyDown={sendOnEnter}
        />
        {reply.trim() && (
          <button type="submit" className="small-button primary-button" disabled={busy}>
            Send
          </button>
        )}
      </form>
      {error && (
        <p className="modal-error" role="alert">
          {error}
        </p>
      )}
      <div className="remark-actions">
        {removing ? (
          <>
            <span>Delete this remark for good?</span>
            <button type="button" className="small-button" onClick={() => setRemoving(false)}>
              Keep
            </button>
            <button
              type="button"
              className="small-button"
              autoFocus
              disabled={busy}
              onClick={() => void run(() => actions.remove(id))}
            >
              Delete
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="small-button"
              disabled={busy}
              onClick={() =>
                void run(() => actions.answer(id, undefined, state === "done" ? "waiting" : "done"))
              }
            >
              {state === "done" ? (
                "Open again"
              ) : (
                <>
                  <Check size={14} aria-hidden="true" /> Done
                </>
              )}
            </button>
            <button
              type="button"
              className="plain-icon"
              aria-label="Delete remark"
              title="Delete remark"
              onClick={() => setRemoving(true)}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </article>
  );
});
