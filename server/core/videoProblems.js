// The videos a screen could not show, as it says in its heartbeat (server/displays.js, web/display/videoProblems.ts).

/** Most of them one display tells of. */
export const MAX_VIDEO_PROBLEMS = 4;
/** Where the video plays: behind the calendar, in the Vídeos layout or a Vídeo card, among the photos. The first ones matter most. */
export const VIDEO_PLACES = ['ambient', 'videos', 'photos'];
/** 'format': the file is there and the browser cannot open it; 'unseen': it plays, and the page never gets a picture of it. */
export const VIDEO_PROBLEMS = ['format', 'unseen'];
