import { createMemo, For, untrack } from "solid-js";
import {
  emptyList,
  langList,
  resetList,
  searchTerm,
  selectedLangs,
  toggleTrimmed,
  trimmed,
  updateSearchTerm,
} from "../state";
import LangItem from "./LangItem";

const LangList = () => {
  const langsToRender = createMemo(() => {
    const lowerCaseSearchTerm = searchTerm().toLowerCase();

    // if trimmed filter out the non-selected langs + those that do not match the query
    if (trimmed()) {
      // Selection changes don't retrim, so deselected langs stay listed for
      // reselection until something else changes the list.
      const selected = untrack(selectedLangs);
      return langList().filter(
        (lang) =>
          selected.has(lang.name) &&
          lang.name.toLowerCase().includes(lowerCaseSearchTerm),
      );
    }

    // filter out those do not match the query
    return langList().filter((lang) =>
      lang.name.toLowerCase().includes(lowerCaseSearchTerm),
    );
  });

  return (
    <div class="legend">
      <div class="list">
        <div class="listScroll">
          <div class="listBox">
            <table>
              <For each={langsToRender()}>
                {(lang) => (
                  <LangItem
                    lang={lang}
                    selected={selectedLangs().has(lang.name)}
                  />
                )}
              </For>
            </table>
          </div>
        </div>
      </div>
      <div class="tools">
        <div
          class="clear interactive"
          onClick={emptyList}
          title="Clear all language selections"
        >
          Empty
        </div>
        <div
          class="reset interactive"
          onClick={resetList}
          title="Reset to originally selected languages"
        >
          Reset
        </div>
        <div
          class={["trim interactive", { checked: trimmed() }]}
          onClick={toggleTrimmed}
          title="Toggle showing selected vs all languages"
        >
          Trim
        </div>
      </div>
      <label class="query">
        <span
          class={["queryClear", searchTerm() ? "icon-close" : "icon-search"]}
          onClick={() => updateSearchTerm("")}
        ></span>
        <input
          title="Filter by name"
          value={searchTerm()}
          onInput={(e) => updateSearchTerm(e.currentTarget.value)}
        />
      </label>
    </div>
  );
};

export default LangList;
