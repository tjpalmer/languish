// Line colors. Each language hashes to one of these slots (parsedData.ts), so
// a language keeps its color whatever its rank. scripts/src/colors.ts picks
// the hash seed so the default view's languages all get different slots.
//
// Ten slots for the ten lines shown by default: six mid-tone hues (white
// rank text) and four light tints (dark rank text). Any two of them, not
// just neighbors, are apart by at least OKLab ΔE 16.2 in normal vision and
// 8.6 under simulated protanopia and deuteranopia, and each has at least 3:1
// contrast on the #333 background (dataviz validate_palette.js, --mode dark
// --surface "#333333" --pairs all). The light tints sit above that check's
// dark lightness band (OKLCH L 0.48-0.70, made for a near-black surface):
// on #333 the band leaves too little room for ten distinct colors.
export const palette = [
  { color: "#6a9ede", ink: "white" }, // blue
  { color: "#ba6640", ink: "white" }, // rust
  { color: "#18957a", ink: "white" }, // teal
  { color: "#fa4a98", ink: "white" }, // pink
  { color: "#10bb2b", ink: "white" }, // green
  { color: "#8560fb", ink: "white" }, // violet
  { color: "#fe987c", ink: "#333" }, // peach
  { color: "#47d9bb", ink: "#333" }, // mint
  { color: "#f1bafe", ink: "#333" }, // lavender
  { color: "#e8dc59", ink: "#333" }, // yellow
];
