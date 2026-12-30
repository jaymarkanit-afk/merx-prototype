import type { KeyboardEvent, MouseEvent } from "react";
import { Link } from "react-router";
import { Chevron, Icon } from "../../app/icons";
import { GROUPS, SECTIONS, sectionPath, type SectionKey } from "./sections";

const ROW_KEYS = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];

/** As the old tabs: the arrow keys, Home and End move between the rows (Enter opens one). */
function moveBetweenRows(event: KeyboardEvent<HTMLElement>) {
  if (!ROW_KEYS.includes(event.key)) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(".st-row")];
  const index = rows.findIndex((row) => row === document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? rows.length - 1
        : (index + step + rows.length) % rows.length;
  rows[next]?.focus();
}

/**
 * The list of Settings: the search, then each group's parts, each a row that opens its page. A
 * search looks at a part's name, its line, and everything written on its page (a setting's name
 * too, so "footer" finds Store info). A part with changes that aren't saved is marked, as its
 * tab was.
 */
export function SettingsList({
  current,
  unsaved,
  query,
  matches,
  onSearch,
  onOpen,
}: {
  /** The part whose page is open, marked in the list. */
  current: SectionKey | null;
  /** The parts with changes that aren't saved. */
  unsaved: readonly SectionKey[];
  query: string;
  /** The parts the search found; null when nothing is searched. */
  matches: SectionKey[] | null;
  onSearch: (text: string) => void;
  onOpen: (key: SectionKey, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const shown = (key: SectionKey) => !matches || matches.includes(key);
  return (
    <div className="st-list">
      <h2 className="st-list-title" id="settingsListTitle">
        Settings
      </h2>
      <label className="st-search">
        <Icon name="search" size={18} strokeWidth={2.4} />
        <input
          id="settingsSearch"
          type="search"
          placeholder="Search settings"
          aria-label="Search settings"
          autoComplete="off"
          value={query}
          onChange={(event) => onSearch(event.target.value)}
        />
      </label>
      {/* Not a <nav>: the app's menu styles every nav and its links. */}
      <div role="navigation" aria-label="Settings sections" onKeyDown={moveBetweenRows}>
        {GROUPS.map((group) => {
          const keys = group.keys.filter(shown);
          if (!keys.length) return null;
          const id = `settingsGroup-${group.keys[0]}`;
          return (
            <div className="st-group" key={group.title}>
              <h3 className="st-group-title" id={id}>
                {group.title}
              </h3>
              <ul aria-labelledby={id}>
                {keys.map((key) => {
                  const section = SECTIONS.find((entry) => entry.key === key);
                  if (!section) return null;
                  const changed = unsaved.includes(key);
                  return (
                    <li key={key}>
                      {/* Read out as its name, then its line (and "Not saved"). */}
                      <Link
                        className={`st-row${changed ? " has-unsaved-changes" : ""}`}
                        to={sectionPath(key)}
                        data-section-row={key}
                        aria-labelledby={`settingsRowName-${key}`}
                        aria-describedby={
                          changed
                            ? `settingsRowLine-${key} settingsRowUnsaved-${key}`
                            : `settingsRowLine-${key}`
                        }
                        aria-current={current === key ? "page" : undefined}
                        onClick={(event) => onOpen(key, event)}
                      >
                        <Icon name={section.icon} size={24} className="st-row-icon" />
                        <span className="st-row-text">
                          <span className="st-row-name" id={`settingsRowName-${key}`}>
                            {section.title}
                            {changed && (
                              <span className="st-row-unsaved" aria-hidden="true">
                                {" •"}
                              </span>
                            )}
                          </span>
                          <span className="st-row-line" id={`settingsRowLine-${key}`}>
                            {section.line}
                          </span>
                          {changed && (
                            <span className="sr-only" id={`settingsRowUnsaved-${key}`}>
                              Not saved
                            </span>
                          )}
                        </span>
                        <Chevron className="st-row-arrow" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="st-empty" id="settingsSearchEmpty" hidden={matches?.length !== 0}>
        No setting found. Try another word.
      </p>
    </div>
  );
}
