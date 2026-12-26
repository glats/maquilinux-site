{
  description = "Maqui Linux website";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";

  outputs =
    { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
    in
    {
      packages.x86_64-linux.default = pkgs.callPackage ./package.nix { };

      devShells.x86_64-linux.default = pkgs.mkShell { packages = [ pkgs.hugo ]; };
    };
}
