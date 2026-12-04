# iOS 9 (32-bit, e.g. iPad mini 1) build. Needs Theos + the iPhoneOS9.3 SDK (CI sets both up).
export ARCHS = armv7
export TARGET = iphone:clang:9.3:9.0

include $(THEOS)/makefiles/common.mk

SUBPROJECTS = app tweak

# The web core is shared with Android: copy it into the app bundle resources before building.
before-all::
	@rm -rf app/Resources/www
	@mkdir -p app/Resources
	@cp -R ../app/src/main/assets/www app/Resources/www

include $(THEOS_MAKE_PATH)/aggregate.mk
