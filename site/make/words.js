// Reads an idea ("a penguin that slides down a volcano and collects fish") and finds the hero, what to collect, what to avoid, the place and the kind of game.
// Every thing is an emoji, which draw.js turns into a drawing or a 3D model in the look that was chosen. To teach it a word, add it to a list here.
"use strict";
const Words = (() => {
  const list = text => Object.fromEntries(text.trim().split(/\s+/).map(p => { const i = p.indexOf(":"); return [p.slice(0, i), p.slice(i + 1)]; }).flatMap(([names, g]) => names.split(",").map(n => [n, g])));
  // someone or something that can be the hero
  const HEROES = list(`penguin:🐧 cat,kitten,kitty:🐱 dog,puppy:🐶 frog,toad:🐸 bear:🐻 panda:🐼 koala:🐨 monkey,ape:🐵 gorilla:🦍 lion:🦁 tiger:🐯 fox:🦊 wolf:🐺 rabbit,bunny,hare:🐰 mouse:🐭 rat:🐀 hamster:🐹 pig,piglet:🐷 cow:🐮 bull:🐂 horse,pony:🐴 unicorn:🦄 zebra:🦓 giraffe:🦒 elephant:🐘 rhino:🦏 hippo:🦛 camel:🐫 llama,alpaca:🦙 sheep,lamb:🐑 goat:🐐 deer,reindeer:🦌 kangaroo:🦘 sloth:🦥 otter:🦦 hedgehog:🦔 bat:🦇 squirrel,chipmunk:🐿️ raccoon:🦝 skunk:🦨 turtle,tortoise:🐢 snake:🐍 lizard,gecko:🦎 crocodile,alligator,croc:🐊 dinosaur,dino,trex:🦖 brontosaurus:🦕 dragon:🐉 whale:🐳 dolphin:🐬 shark:🦈 octopus,squid,kraken:🐙 crab:🦀 lobster:🦞 shrimp:🦐 pufferfish:🐡 snail:🐌 butterfly:🦋 bee,wasp:🐝 ant:🐜 ladybug,ladybird,beetle:🐞 spider:🕷️ scorpion:🦂 worm,caterpillar:🐛 bird,sparrow,robin:🐦 chicken,hen:🐔 rooster:🐓 chick:🐤 duck:🦆 eagle,hawk:🦅 owl:🦉 parrot:🦜 flamingo:🦩 peacock:🦚 swan,goose:🦢 turkey:🦃
    robot,android,mech:🤖 alien,martian:👽 ghost,spirit:👻 zombie:🧟 vampire,dracula:🧛 wizard,witch,mage,magician:🧙 fairy:🧚 mermaid:🧜 genie:🧞 elf:🧝 ninja:🥷 superhero,hero:🦸 villain:🦹 astronaut,spaceman:👨‍🚀 pirate:🏴‍☠️ knight:🤺 king:🤴 queen,princess:👸 santa:🎅 snowman:⛄ clown:🤡 skeleton,skull:💀 monster,ogre,troll:👹 goblin:👺 cowboy:🤠 chef,cook:👨‍🍳 farmer:👨‍🌾 fireman,firefighter:👨‍🚒 police,cop:👮 detective,spy:🕵️ scientist:👨‍🔬 baby:👶 grandma,granny:👵 grandpa:👴 boy,kid,child:👦 girl:👧 man,guy,dad:👨 woman,mom:👩 soldier:💂
    car,automobile:🚗 racecar,f1:🏎️ taxi,cab:🚕 truck,lorry:🚚 bus:🚌 van:🚐 tractor:🚜 ambulance:🚑 firetruck:🚒 motorbike,motorcycle:🏍️ bike,bicycle:🚲 scooter:🛴 train:🚂 tank:🚙 plane,airplane,jet:✈️ helicopter,chopper:🚁 rocket,spaceship,starship,shuttle:🚀 ufo,saucer:🛸 boat,sailboat:⛵ ship:🚢 speedboat:🚤 canoe,kayak:🛶 submarine:🚤 skateboard,skater:🛹 sled,sledge,sleigh:🛷 surfer:🏄 skier:⛷️ snowboarder:🏂 balloon:🎈`);
  // things: to collect, unless the idea says to stay away from them
  const THINGS = list(`fish:🐟 tropicalfish:🐠 star:⭐ coin,money,cash:💰 gem,diamond,jewel,crystal,treasure,gold:💎 crown:👑 key:🔑 heart,love:❤️ flower:🌸 rose:🌹 sunflower:🌻 mushroom:🍄 leaf:🍃 apple:🍎 pear:🍐 orange:🍊 lemon:🍋 banana:🍌 watermelon,melon:🍉 grape:🍇 strawberry,berry:🍓 cherry:🍒 peach:🍑 pineapple:🍍 coconut:🥥 kiwi:🥝 tomato:🍅 avocado:🥑 broccoli:🥦 carrot:🥕 corn:🌽 pepper,chili:🌶️ potato:🥔 bread:🍞 croissant:🥐 pretzel:🥨 cheese:🧀 egg:🥚 bacon:🥓 pancake:🥞 waffle:🧇 meat,steak:🥩 bone:🦴 burger,hamburger:🍔 fries:🍟 pizza:🍕 hotdog,sausage:🌭 sandwich:🥪 taco:🌮 burrito:🌯 salad:🥗 noodle,ramen:🍜 spaghetti,pasta:🍝 sushi:🍣 rice:🍚 icecream,gelato:🍦 donut,doughnut:🍩 cookie,biscuit:🍪 cake:🍰 cupcake,muffin:🧁 pie:🥧 chocolate:🍫 candy,sweet:🍬 lollipop:🍭 honey:🍯 milk:🥛 coffee:☕ tea:🍵 juice:🧃 popcorn:🍿 ball:⚽ football,soccer:⚽ basketball:🏀 baseball:⚾ tennis:🎾 bowling:🎳 trophy,medal:🏆 present,gift:🎁 toy,teddy:🧸 book:📕 letter,mail:✉️ package,parcel,box:📦 camera:📷 phone:📱 computer,laptop:💻 battery:🔋 bulb,lamp:💡 magnet:🧲 potion:🧪 wand:✨ sword:🗡️ shield:🛡️ bow,arrow:🏹 note,music,song:🎵 guitar:🎸 drum:🥁 shell,seashell:🐚 pumpkin:🎃 acorn,nut:🌰 moon:🌙 sun:☀️ planet:🪐 snowflake:❄️ sock:🧦 shoe:👟 hat:🎩 umbrella:☂️ paint:🎨 house:🏠`);
  // things to stay away from, unless the idea says to collect them
  const DANGERS = list(`bomb,mine,dynamite:💣 fire,lava,flame:🔥 rock,stone,boulder:🗿 asteroid,meteor,comet:☄️ lightning,thunder:⚡ tornado,hurricane:🌪️ explosion:💥 poo,poop:💩 cactus:🌵 trap:⚙️ knife:🔪 virus,germ:🦠 storm:⛈️ trash,garbage,rubbish:🗑️ cone:🚧 spike:📌 wave,tsunami:🌊 log:🌳 tree:🌲`);
  // which places there are. sky: top and bottom colour, land: ground, path: where you walk, deco: what stands around, bad: who is dangerous there
  const PLACES = {
    volcano: { words: "volcano lava hell magma", sky: ["#4a1420", "#ff8a3c"], land: "#4b2a2e", path: "#6d3b38", deco: "🌋🗿🔥", air: "☁️", bad: "🔥", good: "💎" },
    snow: { words: "snow ice arctic antarctica winter north ski sled mountain christmas slide glacier", sky: ["#6fb7ee", "#e6f4ff"], land: "#dfeefa", path: "#bcd9ee", deco: "🌲⛄🏔️", bad: "🗿", good: "❄️" },
    sea: { words: "sea ocean underwater water dive submarine reef swim aquarium deep", sky: ["#0a4f8f", "#2fb3d3"], land: "#1a6f9c", path: "#2486b0", deco: "🐚🐠🌿", air: "🐠🐟", bad: "🦈", good: "🐚" },
    space: { words: "space galaxy moon mars planet star universe orbit asteroid", sky: ["#0b0a2a", "#3a2470"], land: "#2b2553", path: "#443a7c", deco: "🪐⭐🌙", air: "🪐⭐🌙", bad: "☄️", good: "⭐" },
    forest: { words: "forest wood jungle tree garden park nature camp", sky: ["#58b4d9", "#c9efc4"], land: "#4c9a4f", path: "#a98556", deco: "🌲🌳🍄", bad: "🐍", good: "🍓" },
    desert: { words: "desert sand egypt pyramid cowboy west canyon", sky: ["#f0a04b", "#ffe1a0"], land: "#e2b266", path: "#c98f4a", deco: "🌵🗿🐫", bad: "🦂", good: "💰" },
    city: { words: "city town street road traffic building downtown skyscraper rooftop highway", sky: ["#6aa7e8", "#ffd9b0"], land: "#7ba05f", path: "#4a525c", deco: "🏢🏠🌳", bad: "🚗", good: "💰" },
    kitchen: { words: "kitchen table restaurant cook food cafe bakery diner", sky: ["#ffb86b", "#ffe9c7"], land: "#e8c08d", path: "#c4875a", deco: "🍽️🥄🧂", air: "🥄🍴", bad: "🔪", good: "🍪" },
    castle: { words: "castle dungeon knight medieval kingdom tower palace maze", sky: ["#3c4a78", "#b48fc0"], land: "#5f6a72", path: "#8a8f98", deco: "🏰🌲🛡️", bad: "🐉", good: "👑" },
    spooky: { words: "haunted spooky halloween graveyard horror night dark scary ghost witch cemetery", sky: ["#1a1033", "#5a2f6e"], land: "#33254d", path: "#4f3b6b", deco: "🎃🌲💀", air: "🌙⭐🦇", bad: "👻", good: "🍬" },
    beach: { words: "beach island summer tropical palm surf coast", sky: ["#38b6e8", "#ffe7ad"], land: "#f1d28c", path: "#d9ac62", deco: "🌴🐚⛱️", bad: "🦀", good: "🥥" },
    farm: { words: "farm barn field ranch harvest", sky: ["#66bdf0", "#eaf7c8"], land: "#7fb545", path: "#b98a4c", deco: "🌻🐄🌾", bad: "🐂", good: "🥕" },
    clouds: { words: "sky cloud heaven air wind", sky: ["#3f8fe8", "#d9f1ff"], land: "#bfe3f7", path: "#ffffff", deco: "☁️🌈☁️", air: "☁️🌈☁️", bad: "⛈️", good: "🎈" },
    school: { words: "school class homework classroom teacher library", sky: ["#7cc3b4", "#fff1c9"], land: "#c7a06d", path: "#8f6b45", deco: "📚🏫🖍️", bad: "✏️", good: "📕" },
    candy: { words: "candy dessert sugar chocolate sweet bakery", sky: ["#ff9ecb", "#fff0c9"], land: "#ff8fb8", path: "#8b4a3a", deco: "🍭🧁🍬", air: "🍬☁️🍭", bad: "🦷", good: "🍬" },
    stadium: { words: "stadium pitch court arena sport match", sky: ["#4f9de0", "#e4f4d8"], land: "#3f9b4b", path: "#58b862", deco: "🚩🏟️🏆", bad: "🚧", good: "🏆" },
  };
  // the kinds of game in games.js, and the words that ask for them. The first group counts double
  const KINDS = {
    run: ["Race and dodge", "race racing run runner slide sliding ski skiing drive driving ride skate dodge chase chased sled speed", "car truck fast road surf avoid escape motorbike"],
    jump: ["Jump higher and higher", "jump jumping climb climbing hop bounce up trampoline parkour platform platformer", "tower mountain cloud frog rabbit kangaroo sky high"],
    cross: ["Cross over safely", "cross crossing frogger crossy", "road river street traffic frog chicken lava"],
    shoot: ["Fight them off", "shoot shooting shooter fight fighting battle war attack defend blast zap laser kill destroy defeat invade invasion", "zombie tank alien robot soldier army gun monster wizard space"],
    maze: ["Find the way in a maze", "maze labyrinth lost explore dungeon pacman hide sneak heist", "escape find ghost key castle dark light treasure"],
    stack: ["Stack a tower", "stack stacking pile build building balance tower tetris", "block pancake box high burger cake"],
    catch: ["Catch what falls", "catch catching fall falling rain raining basket drop juggle", "collect fruit egg star candy"],
    fly: ["Fly through the gaps", "fly flying flap flappy soar glide swim swimming dive diving deliver delivers delivering", "bird plane rocket dragon bee submarine helicopter balloon fish whale pizza ufo"],
    eat: ["Eat and grow", "eat eating eats grow growing hungry swallow devour feed gobble", "fish shark snake dinosaur food big giant monster blob"],
    smash: ["Smash all the blocks", "smash break breaking brick breakout pong paddle bat wreck demolish", "ball wall block bounce hammer glass"],
  };
  const TWISTS = {
    none: ["Nothing extra", ""], dark: ["The lights go out", "dark light lights night cave torch blackout"], wind: ["Gusts of wind", "wind windy storm hurricane tornado blow"],
    giants: ["Giants show up", "giant giants boss big huge massive"], rush: ["Double speed bursts", "fast faster speed hyper crazy turbo quick"],
  };
  const NO_WIND = ["cross", "maze", "smash", "stack"], NO_GIANTS = ["maze", "stack", "smash", "cross"];
  const GOOD = new Set("collect collects collecting catch catches catching eat eats eating grab grabs find finds finding get gets getting deliver delivers delivering stack stacking save saves rescue pick picks steal steals gather love loves want wants need needs hunt hunting for".split(" "));
  const BAD = new Set("avoid avoids avoiding dodge dodges dodging escape escapes escaping from fight fights fighting shoot shoots shooting against beat beats kill kills killing destroy destroys defeat chased attack attacks attacking over cross crossing crosses past without versus vs battle battles hit".split(" "));
  // what an animal likes, when the idea doesn't say
  const LIKES = { "🐧": "🐟", "🐱": "🐟", "🐶": "🦴", "🐻": "🍯", "🐼": "🎋", "🐵": "🍌", "🦍": "🍌", "🐰": "🥕", "🐭": "🧀", "🐀": "🧀", "🐹": "🌰", "🐿️": "🌰", "🐴": "🍎", "🐷": "🍎", "🐸": "🦋", "🦈": "🐟", "🐳": "🦐", "🐝": "🌸", "🦋": "🌸", "🦖": "🥩", "🦁": "🥩", "🐯": "🥩", "🤖": "🔋", "🧟": "🧠", "🧛": "🍅", "🧙": "🧪", "👨‍🍳": "🥞", "👨‍🚀": "⭐", "🏴‍☠️": "💎", "🎅": "🎁", "⛄": "🥕", "👽": "🐄", "🐔": "🌽", "🐤": "🌽", "🐢": "🍓", "🦄": "🌈", "🐉": "💎" };
  const STARS = ["🐱", "🤖", "🦖", "👽", "🐧"];                            // to choose from when the idea has no hero we know
  const NAMES = Object.fromEntries([...Object.entries(THINGS), ...Object.entries(DANGERS), ...Object.entries(HEROES)].reverse().map(([n, g]) => [g, n]));   // the first name of each emoji
  Object.assign(NAMES, { "🗿": "stone head", "⚙️": "trap", "🌈": "rainbow", "🧠": "brain", "🎋": "bamboo", "🐄": "cow", "🦷": "tooth", "✏️": "pencil", "🐂": "bull", "🔪": "knife", "👨‍🍳": "chef", "🏴‍☠️": "pirate" });
  const ONE = { "🐟": "fish", "🥷": "ninja" };
  const nameOf = g => ONE[g] || NAMES[g] || "star";
  const many = g => { const n = nameOf(g); return /(fish|sheep|deer|money|lava|corn|bacon|honey|squid|trash|fire|dynamite|bamboo|sushi|rice|milk|coffee|tea|juice|popcorn|bread|cheese|lightning|police)$/.test(n) ? n : /tooth$/.test(n) ? "teeth" : /mouse$/.test(n) ? "mice" : /(man)$/.test(n) ? n.replace(/man$/, "men") : /[^aeiou]y$/.test(n) ? n.slice(0, -1) + "ies" : /(s|x|ch|sh|potato|tomato)$/.test(n) ? n + "es" : /(leaf|wolf|knife)$/.test(n) ? n.replace(/fe?$/, "ves") : n + "s"; };
  const single = w => [w, w.replace(/ies$/, "y"), w.replace(/ves$/, "f"), w.replace(/es$/, ""), w.replace(/s$/, ""), { mice: "mouse", geese: "goose", wolves: "wolf", men: "man", children: "child", teeth: "tooth", fishes: "fish" }[w]].filter(Boolean);
  const look = (table, w) => { for (const s of single(w)) if (Object.hasOwn(table, s)) return table[s]; };

  function read(idea) {
    const text = idea.toLowerCase().replace(/ice[\s-]cream/g, "icecream").replace(/hot[\s-]dog/g, "hotdog").replace(/space[\s-]ship/g, "spaceship").replace(/t[\s-]rex/g, "trex").replace(/race[\s-]car/g, "racecar").replace(/fire[\s-]truck/g, "firetruck");
    const words = text.match(/[\p{L}\d]+/gu) || [], has = l => words.some(w => single(w).some(s => l.includes(s)));
    let hero = null, good = null, bad = null, wants = null, since = 9;
    for (const w of words) {
      since++;
      if (GOOD.has(w)) { wants = "good"; since = 0; continue; } if (BAD.has(w)) { wants = "bad"; since = 0; continue; }
      if (since > 4) wants = null;
      const h = look(HEROES, w), t = look(THINGS, w), d = look(DANGERS, w), any = h || t || d; if (!any) continue;
      if (wants === "good") good ||= any; else if (wants === "bad") { if (any !== hero) bad ||= any; } else if (h && !hero) hero = h; else if (t) good ||= t; else if (d) bad ||= d; else if (any !== hero) bad ||= any;
    }
    if (!hero && bad && Object.values(HEROES).includes(bad) && !good) { hero = bad; bad = null; }
    const known = !!(hero || good || bad);
    let place = null, most = 0;
    for (const [k, p] of Object.entries(PLACES)) { const n = p.words.split(" ").filter(x => has([x])).length; if (n > most) { most = n; place = k; } }
    const score = Object.entries(KINDS).map(([k, [, strong, weak]]) => { const s = strong.split(" "), v = weak.split(" "); return [k, words.reduce((n, w) => n + (single(w).some(x => s.includes(x)) ? 3 : single(w).some(x => v.includes(x)) ? 1 : 0), 0)]; });
    let twist = "none"; for (const [k, [, l]] of Object.entries(TWISTS)) if (l && has(l.split(" "))) { twist = k; break; }
    return { hero, good, bad, place, score, twist, known, placed: !!place, words };
  }
  return { read, HEROES, PLACES, KINDS, TWISTS, NO_WIND, NO_GIANTS, LIKES, STARS, nameOf, many };
})();
if (typeof module !== "undefined") module.exports = Words;
