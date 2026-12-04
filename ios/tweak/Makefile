include $(THEOS)/makefiles/common.mk

TWEAK_NAME = SoftWakeSB

SoftWakeSB_FILES = Tweak.m
SoftWakeSB_FRAMEWORKS = UIKit Foundation CoreFoundation
SoftWakeSB_CFLAGS = -fobjc-arc
SoftWakeSB_LDFLAGS = -Wl,-undefined,dynamic_lookup

include $(THEOS_MAKE_PATH)/tweak.mk
