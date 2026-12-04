// SoftWakeSB: runs inside SpringBoard. On the Darwin notification "app.softwake.wake" it turns the screen on,
// tries to dismiss the lock screen (works only when no passcode is set), and brings Soft Wake to the front.
// All private calls are looked up at runtime and guarded, so an API that differs on a given iOS build is skipped
// instead of crashing SpringBoard. *Signatures are from iOS 7-9 era headers and are unverified on a real iOS 9.3.5 device.
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <objc/message.h>
#import <dlfcn.h>

@interface SBBacklightController : NSObject
+ (id)sharedInstance;
- (void)turnOnScreenFullyWithBacklightSource:(int)source;
- (void)cancelLockScreenIdleTimer;
@end

@interface SBLockScreenManager : NSObject
+ (id)sharedInstance;
- (BOOL)isUILocked;
- (void)unlockUIFromSource:(int)source withOptions:(id)options;
@end

static void launchApp(void) {
    typedef int (*LaunchFn)(CFStringRef, Boolean);
    static LaunchFn fn = NULL;
    if (!fn) {
        void *h = dlopen("/System/Library/PrivateFrameworks/SpringBoardServices.framework/SpringBoardServices", RTLD_LAZY);
        if (h) fn = (LaunchFn)dlsym(h, "SBSLaunchApplicationWithIdentifier");
    }
    if (fn) fn(CFSTR("app.softwake"), false);
}

static void wakeNow(void) {
    Class bl = objc_getClass("SBBacklightController");
    id blc = bl ? [bl sharedInstance] : nil;
    if ([blc respondsToSelector:@selector(cancelLockScreenIdleTimer)]) [blc cancelLockScreenIdleTimer];
    if ([blc respondsToSelector:@selector(turnOnScreenFullyWithBacklightSource:)]) [blc turnOnScreenFullyWithBacklightSource:1];

    Class lm = objc_getClass("SBLockScreenManager");
    id lmc = lm ? [lm sharedInstance] : nil;
    if ([lmc respondsToSelector:@selector(unlockUIFromSource:withOptions:)]) [lmc unlockUIFromSource:6 withOptions:nil];

    launchApp();
    // The lock screen can take a moment; ask once more shortly after.
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{ launchApp(); });
}

static void wakeCallback(CFNotificationCenterRef c, void *o, CFStringRef n, const void *obj, CFDictionaryRef u) {
    dispatch_async(dispatch_get_main_queue(), ^{ wakeNow(); });
}

__attribute__((constructor)) static void init(void) {
    CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), NULL, wakeCallback,
                                    CFSTR("app.softwake.wake"), NULL, CFNotificationSuspensionBehaviorDeliverImmediately);
}
