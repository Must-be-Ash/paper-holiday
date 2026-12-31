// What the starter library asks the cutter for. Each is cut a few times in
// the sandbox (`/library` in chat); the best cut is kept in library/cut/<id>.json.
// The hand-made pieces (reindeer, pine tree, cottage, backdrops) are not here.
export type LibraryPrompt = { id: string; set: "christmas" | "hanukkah" | "new-year" | "winter" | "pets"; prompt: string };

const HANG = "It hangs or floats: put the anchor at its top centre.";
const STAND = "It stands on the ground: put the anchor at the middle of its base.";
const SKY = "It floats in the sky: put the anchor at its centre.";

export const LIBRARY_PROMPTS: LibraryPrompt[] = [
  { id: "sleigh", set: "christmas", prompt: `Santa's empty sleigh, side view facing right, with curled runners and a sack of presents in the back. ${STAND}` },
  { id: "santa", set: "christmas", prompt: `Santa Claus standing, front view, red suit with white trim, black belt with a gold buckle, big white beard, red hat with a pom-pom, black boots. ${STAND}` },
  { id: "elf", set: "christmas", prompt: `A Christmas elf standing, front view, green tunic with a red collar, pointy hat with a bell, striped stockings, curled shoes, pointy ears. ${STAND}` },
  { id: "elf-hat", set: "christmas", prompt: `An elf hat on its own: green, floppy, with a white fur brim and a gold bell on the tip. ${STAND}` },
  { id: "tree-star", set: "christmas", prompt: `A five-pointed gold star for the top of a Christmas tree, with a small inner star in a lighter paper. ${SKY}` },
  { id: "stocking", set: "christmas", prompt: `A Christmas stocking with a white cuff, a hanging loop, and a simple pattern (stripes or a snowflake) on the foot. ${HANG}` },
  { id: "gift", set: "christmas", prompt: `A wrapped present box, three-quarter front view, with a ribbon around it and a big bow on top. ${STAND}` },
  { id: "candy-cane", set: "christmas", prompt: `A candy cane with red and white stripes, the hook at the top facing left. ${STAND}` },
  { id: "wreath", set: "christmas", prompt: `A round evergreen wreath with red berries and a red bow at the bottom. ${HANG}` },
  { id: "ornament", set: "christmas", prompt: `A round glass bauble ornament with a gold cap and loop, and a band of pattern around its middle. ${HANG}` },
  { id: "gingerbread", set: "christmas", prompt: `A gingerbread person, front view, with white icing zigzags on the arms and legs, two buttons and a smile made of icing dots. ${STAND}` },
  { id: "menorah", set: "hanukkah", prompt: `A Hanukkah menorah with nine branches, the middle (shamash) raised higher, all candles lit. ${STAND}` },
  { id: "dreidel", set: "hanukkah", prompt: `A dreidel, three-quarter view, with a handle on top, a pointed bottom, and a Hebrew letter on its front face. ${STAND}` },
  { id: "star-of-david", set: "hanukkah", prompt: `A Star of David made of two interlocking triangles cut from paper, in blue and silver-white. ${SKY}` },
  { id: "gelt", set: "hanukkah", prompt: `A small pile of Hanukkah gelt: four gold foil chocolate coins, overlapping, one standing on its edge. ${STAND}` },
  { id: "candles", set: "hanukkah", prompt: `Three tall candles of different heights in simple holders, lit, with soft flames. ${STAND}` },
  { id: "fireworks", set: "new-year", prompt: `A burst of fireworks: a big round starburst of rays with a smaller burst beside it, in gold and pink. ${SKY}` },
  { id: "clock", set: "new-year", prompt: `A round clock face showing almost midnight (hands just before 12), with a simple frame and a bell on top. ${SKY}` },
  { id: "champagne", set: "new-year", prompt: `Two champagne flutes clinking, tilted toward each other, with bubbles and a little splash. ${STAND}` },
  { id: "confetti", set: "new-year", prompt: `A scatter of confetti and paper streamers: small rectangles, circles and two curly streamers, many colours. ${SKY}` },
  { id: "numerals-2027", set: "new-year", prompt: `The year "2027" as four bold, chunky paper-cut digits side by side, each a separate part named digit-2, digit-0, digit-2b, digit-7. ${SKY}` },
  { id: "snowman", set: "winter", prompt: `A snowman of three snowballs, with a top hat, a carrot nose, coal eyes and buttons, stick arms and a red scarf. ${STAND}` },
  { id: "forest", set: "winter", prompt: `A small cluster of five pine trees of different heights and greens, some with snow on their tips. ${STAND}` },
  { id: "snowflake", set: "winter", prompt: `A six-pointed paper snowflake with symmetrical branches, like one cut from folded paper. ${SKY}` },
  { id: "mittens", set: "winter", prompt: `A pair of knitted mittens joined by a string, with a cuff and a simple pattern band. ${HANG}` },
  { id: "scarf", set: "winter", prompt: `A striped knitted scarf, loosely draped in an S curve, with fringe at both ends. ${STAND}` },
  { id: "sled", set: "winter", prompt: `A wooden sled, side view facing right, with curled metal runners and a rope. ${STAND}` },
  { id: "skates", set: "winter", prompt: `A pair of white ice skates with laces and silver blades, side by side. ${STAND}` },
  { id: "cardinal", set: "winter", prompt: `A red cardinal bird perched, side view facing right, with its crest, black mask and orange beak. ${STAND}` },
  { id: "fox", set: "winter", prompt: `A red fox sitting, three-quarter view facing right, with a big bushy white-tipped tail curled around its feet. ${STAND}` },
  { id: "dog", set: "pets", prompt: `A friendly dog sitting, three-quarter view facing right, medium size, floppy ears, wagging tail, red collar. ${STAND}` },
  { id: "cat", set: "pets", prompt: `A cat sitting, side view facing right, tail curled around its paws, pointy ears, whiskers, a small bell collar. ${STAND}` },
  { id: "window-frame", set: "winter", prompt: `A big wooden window frame seen from inside a room: a square window with four panes (the panes are empty holes cut out of the frame, so the view behind shows through), a deep windowsill along the bottom, and two short curtains tied at the sides. Fill the whole 200 by 200 canvas. ${STAND}` },
  { id: "city-skyline", set: "new-year", prompt: `A city skyline at night: a row of about eight buildings of different heights and shapes (a tall tower with an antenna, a stepped tower, a domed one), with small lit windows. It spans the full width of the canvas, the base flat along the bottom. ${STAND}` },
  { id: "string-lights", set: "christmas", prompt: `A string of Christmas lights hanging in a gentle swag across the full width of the canvas: a thin dark wire and about nine bulbs in red, gold, green and blue. ${HANG}` },
];
