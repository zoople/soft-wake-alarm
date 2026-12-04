# iOS 9 (32-bit, e.g. iPad mini 1) build. Needs Theos + SDKs (CI sets both up).
# Links against the 10.3 SDK (the 9.3 SDK's stubs fail to link with the current toolchain: liblaunch.dylib not found)
# but sets the deployment target to 9.0, so only APIs that exist on iOS 9 may be used.
export ARCHS = armv7
export TARGET = iphone:clang:10.3:9.0

include $(THEOS)/makefiles/common.mk

SUBPROJECTS = app tweak

# The web core is shared with Android: copy it into the app bundle resources before building.
before-all::
	@rm -rf app/Resources/www
	@mkdir -p app/Resources
	@cp -R ../app/src/main/assets/www app/Resources/www

include $(THEOS_MAKE_PATH)/aggregate.mk
