{
  description = "Development and build environment for the komp_ac Tauri app";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    # Pinned separately from desktop nixpkgs so desktop updates never rebuild
    # or duplicate the Android SDK / NDK, and matching nixos-25.11 lets Nix
    # share individual SDK components across Android projects in /nix/store.
    nixpkgs-android.url = "github:NixOS/nixpkgs/nixos-25.11";
    rust-overlay = {
      url = "github:oxalica/rust-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, nixpkgs-android, rust-overlay, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      # Google does not publish Android NDK / build-tools archives for aarch64-linux.
      androidSystems = [
        "x86_64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems f;

      rustExtensions = [ "rust-src" "rust-analyzer" "clippy" "rustfmt" ];
      androidRustTargets = [
        "aarch64-linux-android"
        "armv7-linux-androideabi"
        "i686-linux-android"
        "x86_64-linux-android"
      ];

    in
    {
      devShells = forAllSystems (system:
        let
          pkgs = import nixpkgs {
            inherit system;
            overlays = [ rust-overlay.overlays.default ];
          };
          rust = pkgs.rust-bin.stable.latest.default.override {
            extensions = rustExtensions;
          };

          commonPackages = [
            pkgs.nodejs_22
            pkgs.yarn
            pkgs.pkg-config
            pkgs.cmake
            pkgs.protobuf
          ];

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
              pkgs.typst
              pkgs.llvmPackages.clang
              pkgs.llvmPackages.libclang.lib
            ] ++ commonPackages ++ tauriLibraries;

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
              echo "yarn tauri:appimage"
            '';
          } // pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
            "CARGO_TARGET_${pkgs.lib.toUpper (builtins.replaceStrings [ "-" ] [ "_" ] pkgs.stdenv.hostPlatform.rust.rustcTarget)}_LINKER" = "${pkgs.llvmPackages.clang}/bin/clang";
            LD_LIBRARY_PATH = pkgs.lib.makeLibraryPath tauriLibraries;
          });
        } // pkgs.lib.optionalAttrs (builtins.elem system androidSystems) (
          let
            pkgsAndroid = import nixpkgs-android {
              inherit system;
              config = {
                allowUnfree = true;
                android_sdk.accept_license = true;
              };
            };

            androidBuildToolsVersion = "36.0.0";
            androidNdkVersion = "27.2.12479018";

            # Emulator support for running built APKs locally. Google only
            # publishes the emulator and x86_64 system images for x86_64
            # hosts, and on Linux it needs KVM plus GL/Vulkan from the host.
            emulatorSupport = pkgsAndroid.stdenv.hostPlatform.isx86_64
              && pkgsAndroid.stdenv.hostPlatform.isLinux;
            emulatorAbi = "x86_64";
            avdName = "komp_ac";
            avdSystemImage = "system-images;android-35;google_apis_playstore;${emulatorAbi}";

            androidSdk = (pkgsAndroid.androidenv.composeAndroidPackages {
              cmdLineToolsVersion = "19.0";
              platformToolsVersion = "36.0.0";
              toolsVersion = null;
              platformVersions = [ "35" "36" ];
              buildToolsVersions = [ "35.0.0" androidBuildToolsVersion ];
              includeEmulator = emulatorSupport;
              includeSystemImages = emulatorSupport;
              abiVersions = [ emulatorAbi ];
              systemImageTypes = [ "google_apis_playstore" ];
              extraLicenses = [
                "android-googletv-license"
                "android-sdk-arm-dbt-license"
                "android-sdk-preview-license"
                "google-gdk-license"
                "intel-android-extra-license"
                "intel-android-sysimage-license"
                "mips-android-sysimage-license"
              ];
              includeSources = false;
              includeNDK = true;
              ndkVersions = [ androidNdkVersion ];
              includeCmake = false;
            }).androidsdk;

            androidSdkRoot = "${androidSdk}/libexec/android-sdk";
            androidNdkHome = "${androidSdkRoot}/ndk/${androidNdkVersion}";
            gradleFlags = pkgsAndroid.lib.concatStringsSep " " (
              (pkgsAndroid.lib.optional pkgsAndroid.stdenv.hostPlatform.isLinux
                "-Dorg.gradle.project.android.aapt2FromMavenOverride=${androidSdkRoot}/build-tools/${androidBuildToolsVersion}/aapt2")
              ++ [
                "-Dorg.gradle.project.android.builder.sdkDownload=false"
                "-Dorg.gradle.jvmargs=-Xmx2g"
              ]
            );

            rustAndroid = pkgs.rust-bin.stable.latest.default.override {
              extensions = rustExtensions;
              targets = androidRustTargets;
            };
          in
          {
            android = pkgs.mkShell ({
              packages = [
                rustAndroid
                androidSdk
                pkgsAndroid.jdk21
              ] ++ commonPackages;

              ANDROID_HOME = androidSdkRoot;
              ANDROID_SDK_ROOT = androidSdkRoot;
              NDK_HOME = androidNdkHome;
              ANDROID_NDK_HOME = androidNdkHome;
              JAVA_HOME = pkgsAndroid.jdk21.home;
              PROTOC = "${pkgs.protobuf}/bin/protoc";

              shellHook = ''
                export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/build-tools/${androidBuildToolsVersion}:$PATH"
                case " ''${GRADLE_OPTS:-} " in
                  *"android.builder.sdkDownload=false"*) ;;
                  *) export GRADLE_OPTS="${gradleFlags}''${GRADLE_OPTS:+ $GRADLE_OPTS}" ;;
                esac

                echo "komp_ac Tauri Android development shell"
                echo "  ANDROID_HOME = $ANDROID_HOME"
                echo "  NDK_HOME     = $NDK_HOME"
                echo "  JAVA_HOME    = $JAVA_HOME"
                echo "Run: yarn install && yarn tauri android init"
                echo "APK: yarn tauri android build --apk --target aarch64"
                echo "All: yarn tauri android build --apk"
                ${pkgsAndroid.lib.optionalString emulatorSupport ''
                  export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/19.0/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"

                  avdDir="$HOME/.android/avd/${avdName}.avd"
                  if [ ! -d "$avdDir" ]; then
                    echo "Creating AVD '${avdName}'..."
                    avdmanager create avd \
                      --name ${avdName} \
                      --package '${avdSystemImage}' \
                      --device pixel_6 \
                      --force
                  fi

                  avdConfig="$avdDir/config.ini"
                  if [ -f "$avdConfig" ]; then
                    sed -i 's/^hw.keyboard = no/hw.keyboard = yes/' "$avdConfig"
                    sed -i 's/^hw.gpu.enabled = no/hw.gpu.enabled = yes/' "$avdConfig"
                    grep -q '^hw.gpu.mode' "$avdConfig" \
                      && sed -i 's/^hw.gpu.mode = .*/hw.gpu.mode = host/' "$avdConfig" \
                      || echo 'hw.gpu.mode = host' >> "$avdConfig"
                    grep -q '^hw.ramSize' "$avdConfig" \
                      && sed -i 's/^hw.ramSize = .*/hw.ramSize = 4096/' "$avdConfig" \
                      || echo 'hw.ramSize = 4096' >> "$avdConfig"
                  fi

                  echo "Emu: emulator -avd ${avdName} -gpu host  # needs /dev/kvm"
                  echo "Install: adb install src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk"
                ''}
              '';
            } // pkgsAndroid.lib.optionalAttrs emulatorSupport {
              QT_QPA_PLATFORM = "wayland;xcb";
              LD_LIBRARY_PATH = pkgsAndroid.lib.makeLibraryPath [
                pkgsAndroid.vulkan-loader
                pkgsAndroid.libGL
              ];
            });
          }
        )
      );

      formatter = forAllSystems (system:
        let
          pkgs = import nixpkgs { inherit system; };
        in
        pkgs.nixpkgs-fmt
      );
    };
}
