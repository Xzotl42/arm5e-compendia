import { customizeConfig, customizeOnInit } from "./customize.js";
import { CompendiaUtils } from "../../arm5e-compendia/scripts/compendia.js";
import { indexAspects } from "./parse.js";
import { ArsBook } from "./ArsBook.js";
Hooks.once("init", async function () {
  game["arm5eCompendia"] = { CompendiaUtils, ArsBook };
  ArsBook.register();

  await customizeOnInit();
});

Hooks.once("i18nInit", async function () {
  // try to load localized aspects
  let module;
  try {
    const langCode = game.i18n.lang;
    // console.warn("Language:", langCode);

    module = await import(`../lang/enchant-aspects_${langCode}.js`);
  } catch (err) {
    module = await import(`../lang/enchant-aspects_en.js`);
  }

  CONFIG.ARM5E.ASPECTS = Object.fromEntries(
    Object.entries(module.ASPECTS).sort((e1, e2) => {
      return e1[1].name.localeCompare(e2[1].name);
    })
  );
  // CONFIG.ARM5E.ASPECTS = indexAspects();
});

Hooks.on("arm5e-config-done", async (config) => {
  await customizeConfig(config);
});
