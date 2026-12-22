import {
  siAnthropic,
  siAppletv,
  siApplemusic,
  siAudible,
  siCrunchyroll,
  siDropbox,
  siDuolingo,
  siFigma,
  siFoxtel,
  siGithub,
  siGoogledrive,
  siHbo,
  siIcloud,
  siNetflix,
  siNordvpn,
  siNotion,
  siParamountplus,
  siPatreon,
  siPlaystation,
  siSpotify,
  siSteam,
  siStrava,
  siTwitch,
  siUbereats,
  siYoutube,
  siYoutubemusic,
  siZoom,
  si1password,
} from "simple-icons";

/** Official Simple Icons marks (CC0), bundled: no network. Only brands the package still ships; others get a letter tile. */
export interface Brand {
  title: string;
  path: string; // 24x24 SVG path
}

const B = (i: { title: string; path: string }): Brand => ({ title: i.title, path: i.path });

const MAP: [RegExp, Brand][] = [
  [/netflix/i, B(siNetflix)],
  [/youtube ?music/i, B(siYoutubemusic)],
  [/youtube/i, B(siYoutube)],
  [/apple ?music/i, B(siApplemusic)],
  [/apple ?tv/i, B(siAppletv)],
  [/icloud|apple one/i, B(siIcloud)],
  [/spotify/i, B(siSpotify)],
  [/paramount/i, B(siParamountplus)],
  [/foxtel/i, B(siFoxtel)],
  [/\bhbo\b|\bmax\b/i, B(siHbo)],
  [/uber ?eats/i, B(siUbereats)],
  [/playstation|psn/i, B(siPlaystation)],
  [/steam/i, B(siSteam)],
  [/audible/i, B(siAudible)],
  [/notion/i, B(siNotion)],
  [/figma/i, B(siFigma)],
  [/zoom/i, B(siZoom)],
  [/github/i, B(siGithub)],
  [/dropbox/i, B(siDropbox)],
  [/google (drive|one)/i, B(siGoogledrive)],
  [/twitch/i, B(siTwitch)],
  [/crunchyroll/i, B(siCrunchyroll)],
  [/patreon/i, B(siPatreon)],
  [/1password/i, B(si1password)],
  [/nordvpn/i, B(siNordvpn)],
  [/duolingo/i, B(siDuolingo)],
  [/strava/i, B(siStrava)],
  [/anthropic|claude/i, B(siAnthropic)],
];

export const brandFor = (name: string): Brand | null => MAP.find(([re]) => re.test(name))?.[1] ?? null;
