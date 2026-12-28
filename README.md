# Maqui Linux website

Source of [maquilinux.org](https://maquilinux.org/), a static Hugo site in English and Spanish. The distribution lives in [glats/maquilinux](https://github.com/glats/maquilinux).

## Preview and build

```sh
nix develop -c hugo server
nix build
```

Without Nix, use Hugo 0.158 or later: `hugo server` to preview and `hugo --minify` to build into `public/`.

## Edit

- Page copy: `content/*.{en,es}.md`. Interface text: `i18n/`.
- New release: update `data/release.toml` and the file names in both Get started pages.
- Design: the palette comes from [DESIGN.md](https://github.com/glats/maquilinux/blob/master/DESIGN.md) in the distribution repository. On wide screens the hero has the headline on the left and a decorative cluster of Primary, Accent and Leaf circles on the right. The downloads band uses Primary in light mode and Surface in dark mode. The site follows `prefers-color-scheme`.

## Deploy

maquilinux.org runs on a NixOS host that pins a commit of this repository, so a push here does not update the live site. To publish, change the `maquilinux-site-src` commit in the NixOS configuration and activate it.

Any static host can serve the build output. The host must provide:

- HTTPS, and a redirect from `www` to the main domain
- `index.html` for directories, and a 404 for missing paths
- the headers `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY`
- for the browser demo, the latest published console release under `/try-assets/guest/`: `manifest.json` and the ISO, kernel and initramfs it names, with range requests for the ISO

For another address, build with `hugo --minify --baseURL <url>`. Downloads and packages are served from `download.maquilinux.org` and `repo.maquilinux.org`, separately from this site.
