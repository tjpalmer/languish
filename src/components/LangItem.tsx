import { dates, translations } from "../parsedData";
import {
  Lang,
  range,
  rankIndices,
  series,
  setHighlighted,
  toggleSelected,
} from "../state";

const customNames: { [key: string]: string } = {
  raku: "perl 6",
};

const customTopics: { [key: string]: string } = {
  "cap'n proto": "capn-proto",
  "c++": "cpp",
  "c#": "csharp",
  "f#": "fsharp",
  "f*": "fstar",
  "graphviz (dot)": "graphviz-dot",
  "objective-c++": "objective-cpp",
  "perl 6": "perl6",
  "q#": "qsharp",
  "ren'py": "renpy",
  "visual basic .net": "visual-basic-net",
};

function links(name: string) {
  const lowerCaseName = name.toLowerCase();
  const customName = customNames[lowerCaseName] || lowerCaseName;
  const customTopic = customTopics[customName] || customName.replace(/ /g, "-");
  const translation = translations[name];
  // TODO Disable link instead of inventing a tag.
  const soTag = translation
    ? translation.stackoverflow.split("|")[0]
    : name.toLowerCase();
  return {
    google: `https://www.google.com/search?q=${encodeURIComponent(
      lowerCaseName,
    )}%20language`,
    topic: `https://github.com/topics/${encodeURIComponent(
      customTopic,
    )}?l=${encodeURIComponent(customName)}`,
    trending: `https://github.com/trending/${encodeURIComponent(
      customName,
    )}?since=daily`,
    stackOverflow: `https://stackoverflow.com/questions/tagged/${encodeURIComponent(
      soTag,
    )}?tab=Newest`,
  };
}

const LangItem = (props: { lang: Lang; selected: boolean }) => {
  const link = () => links(props.lang.name);
  const diff = () => props.lang.diff;
  const since = () => {
    const [end, old] = rankIndices(series(), range());
    return `Rank in ${dates[end]}, change since ${dates[old]}`;
  };

  return (
    <tr
      class="interactive"
      data-name={props.lang.name}
      onClick={() => toggleSelected(props.lang.name)}
      onMouseOver={() => props.selected && setHighlighted(props.lang.name)}
      onMouseOut={() => props.selected && setHighlighted(undefined)}
    >
      <td
        class={["marker", { active: props.selected }]}
        style={
          props.selected
            ? { "background-color": props.lang.color, color: props.lang.ink }
            : {}
        }
      >
        {props.lang.rank}
      </td>
      <td class="label">
        {props.lang.name}
        <div class="info">
          <a
            class="icolink"
            target="__blank"
            href={link().google}
            title="Google Search"
          >
            <span class="icon-google"></span>
          </a>
          <a class="icolink" href={link().topic} title="GitHub Topic">
            <span class="icon-github"></span>
          </a>
          <a
            class="icolink"
            target="__blank"
            href={link().trending}
            title="GitHub Trending"
          >
            <span class="icon-trending-up"></span>
          </a>
          <a
            class="icolink"
            target="__blank"
            href={link().stackOverflow}
            title="Stack Overflow"
          >
            <span class="icon-stack-overflow"></span>
          </a>
        </div>
      </td>
      <td class="change" title={since()}>
        {diff() > 0 ? "+" : ""}
        {diff() !== 0 ? diff() : ""}
      </td>
    </tr>
  );
};

export default LangItem;
