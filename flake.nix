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
            alsa-lib
            at-spi2-core
            cairo
            cups
            dbus
            expat
            fontconfig
            gdk-pixbuf
            gsettings-desktop-schemas
            glib
            glib-networking
            gst_all_1.gstreamer
            gst_all_1.gst-plugins-base
            gtk3
            librsvg
            libsoup_3
            libgbm
            libxcb
            libxcomposite
            libxdamage
            libxext
            libxfixes
            libxkbcommon
            libxrandr
            nspr
            nss
            pango
            systemd
            webkitgtk_4_1
            libx11
          ]);
        in
        {
          default = pkgs.mkShell ({
            nativeBuildInputs = pkgs.lib.optionals pkgs.stdenv.hostPlatform.isLinux [
              pkgs.wrapGAppsHook3
            ];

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
              ${pkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
                export XDG_DATA_DIRS="''${GSETTINGS_SCHEMAS_PATH}:''${XDG_DATA_DIRS:-}"
              ''}

              echo "komp_ac Tauri development shell"
              echo "Run: yarn cache clean && yarn install && yarn tauri dev"
              echo "yarn tauri build --bundles appimage"
            '';
          } // pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
            "CARGO_TARGET_${pkgs.lib.toUpper (builtins.replaceStrings [ "-" ] [ "_" ] pkgs.stdenv.hostPlatform.rust.rustcTarget)}_LINKER" = "${pkgs.llvmPackages.clang}/bin/clang";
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
