{
  description = "Development and build environment for the komp_ac Tauri app";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    rust-overlay = {
      url = "github:oxalica/rust-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, rust-overlay, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems f;

    in
    {
      devShells = forAllSystems (system:
        let
          pkgs = import nixpkgs {
            inherit system;
            overlays = [ rust-overlay.overlays.default ];
          };
          rust = pkgs.rust-bin.stable.latest.default.override {
            extensions = [ "rust-src" "rust-analyzer" "clippy" "rustfmt" ];
          };

          tauriLibraries = [ pkgs.openssl ] ++ pkgs.lib.optionals pkgs.stdenv.hostPlatform.isLinux (with pkgs; [
            cairo
            dbus
            fontconfig
            gdk-pixbuf
            glib
            glib-networking
            gst_all_1.gstreamer
            gst_all_1.gst-plugins-base
            gtk3
            librsvg
            libsoup_3
            pango
            webkitgtk_4_1
            libx11
          ]);
        in
        {
          default = pkgs.mkShell ({
            packages = [
              rust
              pkgs.nodejs_22
              pkgs.yarn
              pkgs.pkg-config
              pkgs.cmake
              pkgs.protobuf
              pkgs.typst
              pkgs.llvmPackages.clang
              pkgs.llvmPackages.libclang.lib
            ] ++ tauriLibraries;

            PKG_CONFIG_PATH = pkgs.lib.makeSearchPathOutput "dev" "lib/pkgconfig" tauriLibraries;
            LIBCLANG_PATH = "${pkgs.llvmPackages.libclang.lib}/lib";

            shellHook = ''
              export CC=clang
              export CXX=clang++

              echo "komp_ac Tauri development shell"
              echo "Run: yarn install && yarn tauri dev"
              echo "Build: yarn tauri build"
            '';
          } // pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
            LD_LIBRARY_PATH = pkgs.lib.makeLibraryPath tauriLibraries;
          });
        }
      );

      formatter = forAllSystems (system:
        let
          pkgs = import nixpkgs { inherit system; };
        in
        pkgs.nixpkgs-fmt
      );
    };
}
