include $(THEOS)/makefiles/common.mk

APPLICATION_NAME = SoftWake

SoftWake_FILES = main.m AppDelegate.m
SoftWake_FRAMEWORKS = UIKit Foundation CoreGraphics AVFoundation MediaPlayer
SoftWake_CFLAGS = -fobjc-arc
# The SDK stubs used by the Linux toolchain omit a few armv7 system symbols (objc_msgSend_stret, __fixdfdi) that the
# real iOS libraries provide at runtime. CI prints the remaining undefined symbols so typos can't hide here.
SoftWake_LDFLAGS = -Wl,-undefined,dynamic_lookup

include $(THEOS_MAKE_PATH)/application.mk
