{
  hugo,
  lib,
  stdenvNoCC,
}:
stdenvNoCC.mkDerivation {
  name = "maquilinux-website";
  src = lib.cleanSource ./.;
  nativeBuildInputs = [ hugo ];
  buildPhase = ''
    runHook preBuild
    (cd static/try-assets && sha256sum --check SHA256SUMS)
    HUGO_CACHEDIR="$TMPDIR/hugo" hugo --minify --noBuildLock --panicOnWarning --destination "$out"
    runHook postBuild
  '';
  dontInstall = true;
}
