{
  description = "Development and build environment for the kompress Tauri app";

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

      mkServeApk = pkgs:
        pkgs.writeShellApplication {
          name = "serve-apk";
          runtimeInputs = [
            pkgs.coreutils
            pkgs.gawk
            pkgs.miniserve
          ] ++ pkgs.lib.optional pkgs.stdenv.hostPlatform.isLinux pkgs.iproute2;
          text = ''
            port="50052"
            bind=""
            iface="wt0"
            variant="debug"
            apk=""

            while [ "$#" -gt 0 ]; do
              case "$1" in
                --release) variant="release"; shift ;;
                --debug) variant="debug"; shift ;;
                --port) port="$2"; shift 2 ;;
                --bind) bind="$2"; shift 2 ;;
                --iface) iface="$2"; shift 2 ;;
                -h|--help)
                  echo "Usage: serve-apk [--debug|--release] [--port 50052] [--bind IP] [--iface wt0] [path/to.apk]"
                  exit 0
                  ;;
                *) apk="$1"; shift ;;
              esac
            done

            if [ -z "$apk" ]; then
              if [ "$variant" = "release" ]; then
                apk="src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk"
              else
                apk="src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk"
              fi
            fi

            if [ ! -f "$apk" ]; then
              echo "APK not found: $apk" >&2
              exit 1
            fi

            if [ -z "$bind" ]; then
              bind="$(ip -4 -o addr show dev "$iface" 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -n1 || true)"
              if [ -z "$bind" ]; then
                echo "No IPv4 on '$iface'; pass --bind <ip>." >&2
                exit 1
              fi
            fi

            exec miniserve -i "$bind" -p "$port" --qrcode "$(dirname "$apk")"
          '';
        };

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
              pkgs.llvmPackages.lld
            ] ++ commonPackages ++ tauriLibraries;

            PKG_CONFIG_PATH = pkgs.lib.makeSearchPathOutput "dev" "lib/pkgconfig" tauriLibraries;
            LIBCLANG_PATH = "${pkgs.llvmPackages.libclang.lib}/lib";

            shellHook = ''
              export CC=clang
              export CXX=clang++
              ${pkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
                export XDG_DATA_DIRS="''${GSETTINGS_SCHEMAS_PATH}:''${XDG_DATA_DIRS:-}"
              ''}

              echo "kompress Tauri development shell"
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

            androidCmdLineToolsVersion = "19.0";
            androidBuildToolsVersion = "36.0.0";
            androidNdkVersion = "27.2.12479018";

            # Emulator support for running built APKs locally. Google only
            # publishes the emulator and x86_64 system images for x86_64
            # hosts, and on Linux it needs KVM plus GL/Vulkan from the host.
            emulatorSupport = pkgsAndroid.stdenv.hostPlatform.isx86_64
              && pkgsAndroid.stdenv.hostPlatform.isLinux;
            emulatorAbi = "x86_64";
            avdName = "kompress";
            avdApiLevel = "35";
            avdSystemImageType = "google_apis_playstore";
            avdSystemImage = "system-images;android-${avdApiLevel};${avdSystemImageType};${emulatorAbi}";

            androidBaseSdk = (pkgsAndroid.androidenv.composeAndroidPackages {
              cmdLineToolsVersion = androidCmdLineToolsVersion;
              platformToolsVersion = "36.0.0";
              toolsVersion = null;
              platformVersions = [ "35" "36" ];
              buildToolsVersions = [ "35.0.0" androidBuildToolsVersion ];
              includeEmulator = false;
              includeSystemImages = false;
              includeSources = false;
              includeNDK = true;
              ndkVersions = [ androidNdkVersion ];
              includeCmake = false;
            }).androidsdk;

            # Compose emulator + system image for only the AVD's API level so
            # we don't fetch an extra system image for API 36.
            androidEmulatorSdk = (pkgsAndroid.androidenv.composeAndroidPackages {
              cmdLineToolsVersion = androidCmdLineToolsVersion;
              platformToolsVersion = "36.0.0";
              toolsVersion = null;
              platformVersions = [ avdApiLevel ];
              buildToolsVersions = [ androidBuildToolsVersion ];
              includeEmulator = true;
              includeSystemImages = true;
              abiVersions = [ emulatorAbi ];
              systemImageTypes = [ avdSystemImageType ];
              includeSources = false;
              includeNDK = false;
              includeCmake = false;
            }).androidsdk;

            androidSdk =
              if emulatorSupport then
                pkgsAndroid.runCommand "android-sdk-with-emulator" { } ''
                  mkdir -p "$out/libexec/android-sdk"
                  for entry in "${androidBaseSdk}/libexec/android-sdk/"*; do
                    name="$(basename "$entry")"
                    case "$name" in
                      cmdline-tools|emulator|system-images) continue ;;
                    esac
                    ln -s "$entry" "$out/libexec/android-sdk/$name"
                  done
                  # Take cmdline-tools from androidEmulatorSdk too: nixpkgs wraps
                  # avdmanager with its own store ANDROID_SDK_ROOT, and avdmanager
                  # derives sdk_root from its resolved script path, so taking it
                  # from androidBaseSdk would hide system-images.
                  ln -s "${androidEmulatorSdk}/libexec/android-sdk/cmdline-tools" "$out/libexec/android-sdk/cmdline-tools"
                  ln -s "${androidEmulatorSdk}/libexec/android-sdk/emulator" "$out/libexec/android-sdk/emulator"
                  ln -s "${androidEmulatorSdk}/libexec/android-sdk/system-images" "$out/libexec/android-sdk/system-images"
                  if [ -d "${androidEmulatorSdk}/bin" ]; then
                    mkdir -p "$out/bin"
                    for entry in "${androidEmulatorSdk}/bin/"*; do
                      name="$(basename "$entry")"
                      [ "$name" = "emulator" ] && continue
                      ln -s "$entry" "$out/bin/$name"
                    done
                  fi
                ''
              else
                androidBaseSdk;

            androidSdkRoot = "${androidSdk}/libexec/android-sdk";
            androidNdkHome = "${androidSdkRoot}/ndk/${androidNdkVersion}";

            # Scope GL/Vulkan LD_LIBRARY_PATH and Qt platform to the emulator
            # binary instead of leaking nixos-25.11 libs into the whole shell.
            emulatorWrapper = pkgsAndroid.writeShellScriptBin "emulator" ''
              export QT_QPA_PLATFORM="''${QT_QPA_PLATFORM:-xcb}"
              export LD_LIBRARY_PATH="${pkgsAndroid.lib.makeLibraryPath [
                pkgsAndroid.vulkan-loader
                pkgsAndroid.libGL
              ]}''${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
              exec "${androidSdkRoot}/emulator/emulator" "$@"
            '';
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
              nativeBuildInputs = pkgs.lib.optionals pkgs.stdenv.hostPlatform.isLinux [
                pkgs.wrapGAppsHook3
              ];

              packages = [
                rustAndroid
                androidSdk
                pkgsAndroid.jdk21
                (mkServeApk pkgs)
                pkgs.typst
                pkgs.llvmPackages.clang
                pkgs.llvmPackages.libclang.lib
                pkgs.llvmPackages.lld
              ] ++ commonPackages ++ tauriLibraries
                ++ pkgsAndroid.lib.optional emulatorSupport emulatorWrapper;

              ANDROID_HOME = androidSdkRoot;
              ANDROID_SDK_ROOT = androidSdkRoot;
              NDK_HOME = androidNdkHome;
              ANDROID_NDK_HOME = androidNdkHome;
              JAVA_HOME = pkgsAndroid.jdk21.home;
              PROTOC = "${pkgs.protobuf}/bin/protoc";
              PKG_CONFIG_PATH = pkgs.lib.makeSearchPathOutput "dev" "lib/pkgconfig" tauriLibraries;
              LIBCLANG_PATH = "${pkgs.llvmPackages.libclang.lib}/lib";
              # Skip massive DWARF debug info in Android debug Rust builds so dev APKs stay small and link fast.
              CARGO_PROFILE_DEV_DEBUG = "0";

              shellHook = ''
                export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/build-tools/${androidBuildToolsVersion}:$PATH"
                ${pkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
                  export XDG_DATA_DIRS="''${GSETTINGS_SCHEMAS_PATH}:''${XDG_DATA_DIRS:-}"
                ''}
                case " ''${GRADLE_OPTS:-} " in
                  *"android.builder.sdkDownload=false"*) ;;
                  *) export GRADLE_OPTS="${gradleFlags}''${GRADLE_OPTS:+ $GRADLE_OPTS}" ;;
                esac

                echo "kompress Tauri Desktop + Android development shell"
                echo "  ANDROID_HOME = $ANDROID_HOME"
                echo "  NDK_HOME     = $NDK_HOME"
                echo "  JAVA_HOME    = $JAVA_HOME"
                echo "Desktop: yarn cache clean && yarn install && yarn tauri dev"
                echo "APK: yarn tauri android build --debug --apk --target aarch64"
                echo "Release APK: yarn tauri android build --apk --target aarch64"
                echo "Phone: serve-apk  # serves APK on wt0:50052 via miniserve (--release)"
                ${pkgsAndroid.lib.optionalString emulatorSupport ''
                  export PATH="$ANDROID_HOME/cmdline-tools/${androidCmdLineToolsVersion}/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH:$ANDROID_HOME/emulator"

                  avdRoot="''${ANDROID_AVD_HOME:-''${ANDROID_USER_HOME:-$HOME/.android}/avd}"
                  avdDir="$avdRoot/${avdName}.avd"
                  if [ ! -d "$avdDir" ]; then
                    echo "Creating AVD '${avdName}'..."
                    if echo no | avdmanager create avd \
                      --name "${avdName}" \
                      --package '${avdSystemImage}' \
                      --device pixel_6 \
                      --force; then
                      avdConfig="$avdDir/config.ini"
                      if [ -f "$avdConfig" ]; then
                        set_avd_prop() {
                          key="$1"
                          val="$2"
                          escapedKey="$(printf '%s' "$key" | sed 's/\./\\./g')"
                          if grep -q "^''${escapedKey}[[:space:]]*=" "$avdConfig"; then
                            sed -i "s|^''${escapedKey}[[:space:]]*=.*|''${key}=''${val}|" "$avdConfig"
                          else
                            printf '%s=%s\n' "$key" "$val" >> "$avdConfig"
                          fi
                        }
                        set_avd_prop "hw.keyboard" "yes"
                        set_avd_prop "PlayStore.enabled" "yes"
                        set_avd_prop "hw.gpu.enabled" "yes"
                        set_avd_prop "hw.gpu.mode" "host"
                        set_avd_prop "hw.ramSize" "4096"
                        unset -f set_avd_prop
                      fi
                    fi
                  fi

                  echo "Emu: emulator -avd ${avdName} -gpu host  # needs /dev/kvm"
                  echo "Emu APK: yarn tauri android build --apk --target x86_64"
                  echo "Install: adb install src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk"
                ''}
              '';
            } // pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux (
              let
                hostTarget = builtins.replaceStrings [ "-" ] [ "_" ] pkgs.stdenv.hostPlatform.rust.rustcTarget;
              in
              {
                # Scope host C/C++ linker to the Linux target so Android NDK cross-compiles aren't overridden.
                "CC_${hostTarget}" = "${pkgs.llvmPackages.clang}/bin/clang";
                "CXX_${hostTarget}" = "${pkgs.llvmPackages.clang}/bin/clang++";
                "CARGO_TARGET_${pkgs.lib.toUpper hostTarget}_LINKER" = "${pkgs.llvmPackages.clang}/bin/clang";
                LD_LIBRARY_PATH = pkgs.lib.makeLibraryPath tauriLibraries;
              }
            ));
          }
        )
      );

      apps = forAllSystems (system:
        let
          pkgs = import nixpkgs { inherit system; };
        in
        {
          serve-apk = {
            type = "app";
            program = "${mkServeApk pkgs}/bin/serve-apk";
          };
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
