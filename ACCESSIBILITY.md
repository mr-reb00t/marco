# Accessibility

A family calendar on the wall has to work for everybody at home: a grandparent, a child who is learning to read, somebody
who sees little or who does not use a mouse. This page says what Marco does for that today, what it does not, and how to
tell us about a barrier.

We work towards [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA. We do not claim to meet it: nobody from outside has
reviewed Marco, and the gaps we know of are listed below.

## On the screens

These are set for each screen, in *This screen → Layout → Appearance*, and explained in
[Easier to see](docs/GUIDE.md#easier-to-see):

- **High contrast:** solid cards and black or white text, also over a photo, in the light and the dark theme.
- **Easier reading:** a typeface made for low vision (Atkinson Hyperlegible Next), nothing in small letters, and long titles
  on two lines instead of sliding.
- **Less motion:** no effects, no fades and no sliding text. A device that asks for reduced motion in its own settings
  gets it without turning anything on.
- **Font size**, in *This screen → Settings*.
- **Simple day:** a layout for older people or somebody with memory loss, with the day, the part of the day, the time and
  what comes next in a sentence.

`node scripts/contrast.mjs` measures the text of every layout and card. With *High contrast* on, none is under 4.5:1.

## In the admin and on the phone pages

- The admin works with the keyboard alone: the focus can be seen, stays inside an open dialog and goes back to where it was.
- Lists that are put in order by dragging can also be put in order with the arrow keys or with buttons.
- Fields, buttons and switches have names for screen readers.
- Secondary text, links and labels are at 4.5:1 or more, in both themes.
- Light and dark theme, and ten languages.

## What we know is missing

- The main buttons of the admin have white text on the accent colour: 3.1:1 with the default red.
- We checked the names for screen readers with scripts. Nobody who uses one every day has told us how it goes.
- The screens are made to be looked at: they do not read events aloud, and a touch screen has no other way to use it on the
  screen itself. The same things can be done from the admin or a phone.
- Videos and cameras keep moving with *Less motion*.
- Your own HTML cards, custom CSS and embedded web pages keep their own colours.
- The colours of the calendars are the ones you choose; some are hard to tell apart for people with colour blindness.
  Emojis and names help, and *High contrast* leaves the colour in a bar.

## Tell us about a barrier

Open an [issue](https://github.com/mr-reb00t/marco/issues/new/choose) or write to hello@marcohome.app. Say what you were
trying to do, on which page or screen, and with what (browser, screen reader, zoom, switch...). A barrier counts as a bug,
not as an idea for later.
