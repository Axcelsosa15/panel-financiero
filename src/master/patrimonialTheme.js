import {resolvePaletteTokens,PATRIMONIAL_PALETTE_ID,foregroundOn,rgbChannels} from "../colorPalettes.js";
/** The approved Patrimonial palette retains the exact design-rule fallbacks.
 * Explicit custom palettes instead populate namespaced semantic CSS overrides,
 * including dialogs rendered outside the app wrapper.
 */
const fields=["background","surface","surfaceSecondary","border","textPrimary","textSecondary","primary","primaryHover","primarySubtle","positive","positiveBg","warning","warningBg","negative","negativeBg","editable","editableText","editableBorder","accent","savings","onPrimary","onPrimaryHover","inkRgb","primaryRgb"];
export function themeVar(field){return "--pat-theme-"+field;}
export function applyPatrimonialTheme(scope,prefs,root=typeof document!=="undefined"?document.documentElement:null){
 const {paletteId,tokens,isCustomized}=resolvePaletteTokens(prefs);
 const custom=scope==="patrimonial"&&(paletteId!==PATRIMONIAL_PALETTE_ID||isCustomized);
 if(!root?.style)return custom;
 if(!custom){for(const field of fields)root.style.removeProperty(themeVar(field));return false;}
 const values={...tokens,onPrimary:foregroundOn(tokens.primary),onPrimaryHover:foregroundOn(tokens.primaryHover),inkRgb:rgbChannels(tokens.textPrimary),primaryRgb:rgbChannels(tokens.primary)};
 for(const field of fields)root.style.setProperty(themeVar(field),values[field]);
 return true;
}
