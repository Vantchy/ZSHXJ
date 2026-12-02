/**
 * ZSHXJ · NPC idle dialogue data and portrait expression hints.
 *
 * New lines are used ONLY as fallback for an absent native npcLine.
 * Authored chapter.dialogues, quest-specific speaker changes, review entries,
 * assessments, progress saving and action buttons are completely untouched.
 *
 * Each individual scene uses its own line. Defaults are last-resort safety
 * for character IDs that appear in a future scene without authored text.
 */

const DEFAULT_BY_CHARACTER = {
  "hai": {
    "text": "我想再把每一种可能，亲手验上一遍。",
    "expression": "thinking"
  },
  "artisan-chui": {
    "text": "玉纹不求繁，先求看得明白。",
    "expression": "serious"
  },
  "diviner-zhen": {
    "text": "别急着问答案，先看玉璜如何相合。",
    "expression": "thinking"
  },
  "zi": {
    "text": "先把来去的路理清，再谈结果。",
    "expression": "thinking"
  },
  "chou": {
    "text": "纸上说得通，还要接起来试过才行。",
    "expression": "serious"
  },
  "old-woman": {
    "text": "旧书案还在，只等有人肯细细翻看。",
    "expression": "sad"
  },
  "yangcheng-general": {
    "text": "军令须据实，不容半分含糊。",
    "expression": "serious"
  },
  "yangcheng-officer": {
    "text": "粮数和去向，都得记得分明。",
    "expression": "serious"
  },
  "yangcheng-scout": {
    "text": "前路有些动静，我再去探一探。",
    "expression": "serious"
  },
  "yangcheng-sentry": {
    "text": "口令要对得上，才能放人过去。",
    "expression": "serious"
  },
  "yangcheng-guard": {
    "text": "营门有人守，诸位照规矩走。",
    "expression": "serious"
  },
  "yangcheng-messenger": {
    "text": "符信在此，还须核对印记。",
    "expression": "serious"
  },
  "yin": {
    "text": "事到眼前，总要亲手算个明白。",
    "expression": "thinking"
  },
  "yin-zhong": {
    "text": "议事先辨轻重，急不得。",
    "expression": "serious"
  },
  "yin-zhongyan": {
    "text": "证据若不齐，结论还得缓一缓。",
    "expression": "thinking"
  },
  "yin-xubo": {
    "text": "每一步由谁来做，都得先说清。",
    "expression": "serious"
  },
  "yin-fangshu": {
    "text": "计议既定，接下来便看行动了。",
    "expression": "serious"
  },
  "yin-scout": {
    "text": "山道上又有新报，尚待核实。",
    "expression": "serious"
  },
  "yin-chief": {
    "text": "各方所许之事，须说得明白。",
    "expression": "serious"
  },
  "yin-tang": {
    "text": "事关大局，诸位不妨从容议来。",
    "expression": "serious"
  },
  "yin-qingyi": {
    "text": "你总爱追问，倒也有趣。",
    "expression": "smile"
  },
  "yin-scribe": {
    "text": "数字太多，容我再核一遍。",
    "expression": "thinking"
  },
  "yin-guard": {
    "text": "此处由我守着，诸位放心。",
    "expression": "serious"
  },
  "yin-messenger": {
    "text": "军令不可迟，我得赶紧送去。",
    "expression": "serious"
  },
  "mao": {
    "text": "有些事，记下便不易失去。",
    "expression": "sad"
  },
  "mao-linniang": {
    "text": "走得慢些，也好看看路边的景。",
    "expression": "smile"
  },
  "mao-sui": {
    "text": "每张纸都要收好，往后才查得着。",
    "expression": "serious"
  },
  "mao-he": {
    "text": "我再试一次，这回定会记牢。",
    "expression": "thinking"
  },
  "mao-tianshen": {
    "text": "乡里的借还，总要算得公道。",
    "expression": "serious"
  },
  "mao-dubo": {
    "text": "听准这一声，便知道何时动手。",
    "expression": "smile"
  }
};

const PER_SCENE = {
  "gate-road": {
    "artisan-chui": {
      "text": "眼前这两种玉纹，足够我们从头学起。",
      "expression": "smile"
    }
  },
  "mengjin-jade-courtyard": {
    "artisan-chui": {
      "text": "一村一物先分清，再来想怎么记得多。",
      "expression": "serious"
    }
  },
  "mengjin-diviner-residence": {
    "diviner-zhen": {
      "text": "两枚玉璜换个摆法，意思便不同了。",
      "expression": "thinking"
    }
  },
  "mengjin-school-courtyard": {
    "zi": {
      "text": "别只看结果，把每一种变化列齐。",
      "expression": "thinking"
    },
    "chou": {
      "text": "我想先试一回，看看哪里接错。",
      "expression": "serious"
    }
  },
  "taosi-old-academy": {
    "zi": {
      "text": "案上的旧稿还在，先理清每条去路。",
      "expression": "thinking"
    }
  },
  "yanwei-riverside-day": {
    "zi": {
      "text": "河水自有方向，讯息也该如此。",
      "expression": "thinking"
    }
  },
  "yanwei-riverside-night": {
    "zi": {
      "text": "夜里更要看清，讯息有没有倒流。",
      "expression": "serious"
    }
  },
  "taosi-old-academy-return": {
    "old-woman": {
      "text": "旧案还在，只怕来人忘了它的来路。",
      "expression": "sad"
    }
  },
  "taosi-old-academy-night": {
    "chou": {
      "text": "这一夜要做的门，得经得起试验。",
      "expression": "serious"
    }
  },
  "yangcheng-valley-deception": {
    "yangcheng-scout": {
      "text": "谷口尘土不对，我还得再探一遍。",
      "expression": "serious"
    },
    "yangcheng-general": {
      "text": "军报要核清，不能只凭一眼判断。",
      "expression": "serious"
    }
  },
  "yangcheng-camp-assault": {
    "yangcheng-general": {
      "text": "会攻讲究应合，谁先谁后都要明白。",
      "expression": "serious"
    },
    "yangcheng-officer": {
      "text": "各路兵数记好了，末一笔还须核对。",
      "expression": "thinking"
    }
  },
  "yangcheng-camp-supply": {
    "yangcheng-officer": {
      "text": "粮车的路，我核过两遍仍不敢松懈。",
      "expression": "serious"
    },
    "yangcheng-general": {
      "text": "补给先稳住，阵前才不会乱。",
      "expression": "serious"
    }
  },
  "yangcheng-valley-bivouac": {
    "yangcheng-general": {
      "text": "营盘要守得住，也须看清退路。",
      "expression": "serious"
    },
    "yangcheng-officer": {
      "text": "粮草与哨位都点过，才好安心歇息。",
      "expression": "serious"
    }
  },
  "yangcheng-watch-night": {
    "yangcheng-sentry": {
      "text": "夜里最易听岔，口令请再核一遍。",
      "expression": "serious"
    },
    "yangcheng-guard": {
      "text": "不见真符，我便不能放行。",
      "expression": "serious"
    }
  },
  "yangcheng-camp-seal": {
    "yangcheng-messenger": {
      "text": "符信到了，印记还须再验。",
      "expression": "serious"
    },
    "yangcheng-general": {
      "text": "先验清楚，再传下去也不迟。",
      "expression": "serious"
    },
    "yangcheng-officer": {
      "text": "人名与物数要对得上，才算清楚。",
      "expression": "thinking"
    }
  },
  "yin-zhongcun-tent": {
    "yin-zhong": {
      "text": "众人议事，最怕声音盖过实情。",
      "expression": "serious"
    },
    "yin-zhongyan": {
      "text": "不妨先把几种可能都摆出来。",
      "expression": "thinking"
    },
    "yin-xubo": {
      "text": "部署落到谁肩上，必须讲明白。",
      "expression": "serious"
    },
    "yin-fangshu": {
      "text": "计策既议定，就该准备动身。",
      "expression": "serious"
    }
  },
  "yin-zhenxun-road": {
    "yin-scout": {
      "text": "路口又有新报，真假还在核对。",
      "expression": "serious"
    },
    "yin-fangshu": {
      "text": "再拖下去，山道便要变天色了。",
      "expression": "serious"
    },
    "yin-xubo": {
      "text": "两条路的代价，得算在前头。",
      "expression": "thinking"
    },
    "yin-zhongyan": {
      "text": "前方消息尚有疑点，不宜骤断。",
      "expression": "thinking"
    }
  },
  "yin-jingbo-meeting": {
    "yin-chief": {
      "text": "此番相聚，各家所许之事须明白。",
      "expression": "serious"
    },
    "yin-tang": {
      "text": "诸位有话，不妨当众说清。",
      "expression": "serious"
    },
    "yin-guard": {
      "text": "我守在此处，诸位安心议事。",
      "expression": "serious"
    }
  },
  "yin-jingbo-peach-dusk": {
    "yin-qingyi": {
      "text": "桃花落得快，话倒不妨慢慢说。",
      "expression": "smile"
    },
    "yin-guard": {
      "text": "林外的路已经查过，暂且无碍。",
      "expression": "serious"
    }
  },
  "yin-jingbo-peach-night": {
    "yin-qingyi": {
      "text": "月光照见了来路，却照不清心事。",
      "expression": "sad"
    },
    "yin-guard": {
      "text": "夜深了，我仍在林外守着。",
      "expression": "serious"
    }
  },
  "yin-jingbo-accounts": {
    "yin-scribe": {
      "text": "这些数位，我还得逐项对一遍。",
      "expression": "thinking"
    },
    "yin-guard": {
      "text": "账册交到这里，我会好好看守。",
      "expression": "serious"
    }
  },
  "yin-jingbo-peach-cla": {
    "yin-qingyi": {
      "text": "走得快未必走得稳，你算清了么？",
      "expression": "thinking"
    },
    "yin-guard": {
      "text": "若要继续，记得天黑前回营。",
      "expression": "serious"
    }
  },
  "yin-zhenxun-hq-exam": {
    "yin-tang": {
      "text": "算器既成，不妨让大家看个明白。",
      "expression": "serious"
    },
    "yin-scribe": {
      "text": "终考各路数位，都已经备齐。",
      "expression": "thinking"
    },
    "yin-messenger": {
      "text": "军中来报，正候下一道命令。",
      "expression": "serious"
    }
  },
  "yin-jingbo-peach-vow": {
    "yin-qingyi": {
      "text": "你若记得约定，就不必急着回答。",
      "expression": "smile"
    },
    "yin-guard": {
      "text": "马匹已经备好，只等出发。",
      "expression": "serious"
    }
  },
  "yin-zhenxun-hq-war": {
    "yin-messenger": {
      "text": "前线又有新令，必须立刻送达。",
      "expression": "serious"
    },
    "yin-guard": {
      "text": "营门由我守着，诸位只管议事。",
      "expression": "serious"
    }
  },
  "yin-zhenxun-hq-insight": {
    "yin-scribe": {
      "text": "这卷图谱，后人未必一眼看懂。",
      "expression": "thinking"
    },
    "yin-guard": {
      "text": "帐外安静，传来的消息却不轻。",
      "expression": "sad"
    }
  },
  "yin-jingbo-peach-wait": {
    "yin-guard": {
      "text": "桃林无人，我再沿路寻一寻。",
      "expression": "sad"
    },
    "yin-messenger": {
      "text": "有了消息，我会亲自送来。",
      "expression": "serious"
    }
  },
  "yin-zhenxun-hq-death": {
    "yin-tang": {
      "text": "今日之事，不必在此多言。",
      "expression": "serious"
    },
    "yin-guard": {
      "text": "此处已有守卫，请勿擅入。",
      "expression": "serious"
    }
  },
  "mao-jingbo-peach-return": {
    "mao-linniang": {
      "text": "风有些凉，我们慢些走。",
      "expression": "sad"
    }
  },
  "mao-courtyard-day": {
    "mao-he": {
      "text": "雨后借粮牌乱了，我还想理清它。",
      "expression": "thinking"
    },
    "mao-sui": {
      "text": "借条的日期与数目，我都记好了。",
      "expression": "serious"
    },
    "mao-tianshen": {
      "text": "借了几斗，得让乡里人都认得。",
      "expression": "serious"
    }
  },
  "mao-study-day": {
    "mao-he": {
      "text": "药方上这几笔，我怕又写岔了。",
      "expression": "thinking"
    },
    "mao-sui": {
      "text": "写下了还要能查，别急着收卷。",
      "expression": "serious"
    }
  },
  "mao-ferry-dusk": {
    "mao-he": {
      "text": "木声一响，我便要记住那一刻。",
      "expression": "surprised"
    },
    "mao-sui": {
      "text": "先辨清时刻，再落笔记录。",
      "expression": "thinking"
    },
    "mao-dubo": {
      "text": "击木只一声，错过还得等下一回。",
      "expression": "smile"
    }
  },
  "mao-study-night": {
    "mao-he": {
      "text": "夜里灯暗，慢一点反倒少出错。",
      "expression": "serious"
    },
    "mao-sui": {
      "text": "卷册须存得稳，日后才查得着。",
      "expression": "serious"
    }
  }
};

const VALID_EXPRESSIONS = new Set([
  "smile", "surprised", "angry", "sad", "thinking", "serious"
]);

const KNOWN_NAMES = Object.freeze({
  "亥": "hai",
  "玉匠垂": "artisan-chui",
  "老贞": "diviner-zhen",
  "子": "zi",
  "丑": "chou",
  "老妇": "old-woman",
  "将军": "yangcheng-general",
  "军吏": "yangcheng-officer",
  "哨兵": "yangcheng-sentry",
  "守卒": "yangcheng-guard",
  "信使": "yangcheng-messenger",
  "寅": "yin",
  "钟": "yin-zhong",
  "仲岩": "yin-zhongyan",
  "胥伯": "yin-xubo",
  "方叔": "yin-fangshu",
  "一位首领": "yin-chief",
  "汤": "yin-tang",
  "青衣女子": "yin-qingyi",
  "书吏": "yin-scribe",
  "亲兵": "yin-guard",
  "传令兵": "yin-messenger",
  "卯": "mao",
  "蔺娘": "mao-linniang",
  "穗": "mao-sui",
  "禾": "mao-he",
  "田婶": "mao-tianshen",
  "渡伯": "mao-dubo",
});

/**
 * Used by room-actors.js only when the original dialogue line is blank.
 * Note: both armies have a 斥候, so their IDs MUST stay distinct.
 */
export function npcIdleRecord(locationId, characterId, displayName = "") {
  if (typeof locationId !== "string") return null;
  const id = typeof characterId === "string" && characterId !== "legacy-npc"
    ? characterId
    : KNOWN_NAMES[displayName] ||
      (displayName === "斥候"
        ? locationId.startsWith("yin-") ? "yin-scout" : "yangcheng-scout"
        : null);
  if (!id) return null;
  const scene = PER_SCENE[locationId] || null;
  const value = scene?.[id] ?? DEFAULT_BY_CHARACTER[id] ?? null;
  if (!value || typeof value.text !== "string" ||
      !value.text.trim() || !VALID_EXPRESSIONS.has(value.expression)) {
    return null;
  }
  return value;
}

/**
 * The legacy path already exposes name and a typed `npcLine`. We only add
 * character art emotion for those specific fallback lines. Protagonists use
 * their expression portraits; NPCs registered in the character registry show
 * their registered bust portrait; NPCs without any art retain the original
 * portrait-free appearance.
 */
const appliedFallbacks = new Map();
const portrayedLayouts = new WeakSet();
const HAVE_PORTRAITS = new Set([
  "hai", "zi", "chou", "yin", "mao", "yin-qingyi"
]);

export function registerNpcIdleFallback(locationId, actorId, record) {
  if (typeof locationId !== "string" || !actorId || !record?.text) return;
  appliedFallbacks.set(`${locationId}\u001f${actorId}`, record);
}

let observer = null;
let scheduled = false;

let registryPortraitsPromise = null;
function loadRegistryPortraits() {
  if (!registryPortraitsPromise) {
    registryPortraitsPromise = fetch("/story/characters.json")
      .then(response => (response.ok ? response.json() : {characters: []}))
      .then(data => new Map((data.characters || [])
        .filter(item => item && item.id && item.dialoguePortrait)
        .map(item => [item.id, item.dialoguePortrait])))
      .catch(() => new Map());
  }
  return registryPortraitsPromise;
}

async function syncPortrait() {
  scheduled = false;
  const app = document.getElementById("app");
  if (!app?.classList.contains("page--room")) return;
  const stage = app.querySelector(".room-stage[data-visual-location]");
  if (!stage) return;
  const roomId = stage.dataset.visualLocation;
  const dialogue = stage.querySelector(
    ".room-dialogue.room-dialogue--open:not(.room-dialogue--story)");
  if (!dialogue) return;

  // Never touch the official paragraph player, any review catalogue,
  // task-dependent dialogue, or notification-only panels.
  const layout = dialogue.querySelector(".npc-dialogue-layout");
  if (!layout || portrayedLayouts.has(layout) ||
      layout.querySelector(".npc-dialogue-back-arrow")) return;
  const textNode = layout.querySelector(".npc-dialogue-line");
  if (!textNode) return;  // An actual empty legacy dialogue is never forced.
  const actor = stage.querySelector(
    '.room-world .room-actor--npc[aria-current="true"]'
  ) || stage.querySelector(
    ".room-world .room-actor--npc.room-actor--selected"
  ) || stage.querySelector(
    ".room-world .room-actor--npc:not([hidden])"
  );
  const id = actor?.getAttribute("data-npc-id");
  if (!id) return;
  const idle = appliedFallbacks.get(`${roomId}\u001f${id}`);
  if (!idle) return;

  portrayedLayouts.add(layout);
  const speaker = layout.querySelector(".npc-dialogue-speaker");
  const name = speaker?.textContent?.trim() ||
    actor.querySelector(".room-actor-nametag")?.textContent?.trim() ||
    actor.title?.replace(/^与|交谈$/g, "") || "人物";
  // 主角继续用各自的表情头像；其余 NPC 查登记表，登记了半身像就显示，
  // 没有登记的保持原来的无头像样子。
  const speakerArg = {id, name, expression: idle.expression, hidePortrait: true};
  if (HAVE_PORTRAITS.has(id)) {
    speakerArg.hidePortrait = false;
  } else {
    const portraits = await loadRegistryPortraits();
    if (!layout.isConnected) return;
    const portrait = portraits.get(id);
    if (portrait) {
      speakerArg.portrait = portrait;
      speakerArg.hidePortrait = false;
    }
  }
  window.NPCDialogueDisplay?.setSpeaker?.(speakerArg);
}
function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(syncPortrait);
}
function relevant(change, app) {
  const target = change.target;
  if (target === app) return true;
  if (change.type === "attributes") {
    return target instanceof Element &&
      (target.matches(".room-dialogue") ||
       target.matches(".room-stage"));
  }
  return [...change.addedNodes].some(node =>
    node instanceof Element && (
      node.matches(".room-dialogue,.room-stage") ||
      Boolean(node.querySelector(".room-dialogue,.room-stage"))
    )
  );
}

export function installNpcIdlePortraits() {
  if (typeof document === "undefined" || observer) return;
  const start = () => {
    const app = document.getElementById("app");
    if (!app || observer) return;
    observer = new MutationObserver(changes => {
      if (changes.some(change => relevant(change, app))) schedule();
    });
    observer.observe(app, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ["class"]
    });
    schedule();
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start, {once:true});
  else start();
}
