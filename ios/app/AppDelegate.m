#import "AppDelegate.h"
#import <AVFoundation/AVFoundation.h>
#import <MediaPlayer/MediaPlayer.h>
#import <notify.h>

#define SW_VERSION "0.2.0"
// Darwin notification the SpringBoard tweak listens for: wake the screen and bring this app to the front.
#define SW_WAKE_NOTIFICATION "app.softwake.wake"

@interface AppDelegate () <UIWebViewDelegate>
@property (strong, nonatomic) UIWebView *web;
@property (strong, nonatomic) AVAudioPlayer *keepAlive;   // silent loop: keeps the process (and its timers) running overnight
@property (strong, nonatomic) NSTimer *poll;
@property (copy, nonatomic) NSString *pendingWakeQuery;   // wake page waiting for the app to reach the foreground
@property (assign, nonatomic) BOOL brightnessSaved;
@property (assign, nonatomic) CGFloat savedBrightness;
@property (strong, nonatomic) MPVolumeView *volumeView;
@property (assign, nonatomic) float savedVolume;
@end

@implementation AppDelegate

#pragma mark - lifecycle

- (BOOL)application:(UIApplication *)app didFinishLaunchingWithOptions:(NSDictionary *)opts {
    // Mark our UIWebView's user agent so the shared JS knows to define window.Native (see js/native-shim.js).
    UIWebView *probe = [[UIWebView alloc] initWithFrame:CGRectZero];
    NSString *ua = [probe stringByEvaluatingJavaScriptFromString:@"navigator.userAgent"] ?: @"Mozilla/5.0";
    [[NSUserDefaults standardUserDefaults] registerDefaults:@{ @"UserAgent": [ua stringByAppendingString:@" SoftWakeiOS/" SW_VERSION] }];

    self.window = [[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds];
    self.window.backgroundColor = [UIColor blackColor];
    UIViewController *vc = [[UIViewController alloc] init];
    self.web = [[UIWebView alloc] initWithFrame:vc.view.bounds];
    self.web.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.web.delegate = self;
    self.web.mediaPlaybackRequiresUserAction = NO;
    self.web.allowsInlineMediaPlayback = YES;
    self.web.scrollView.bounces = NO;
    self.web.opaque = NO;
    self.web.backgroundColor = [UIColor blackColor];
    [vc.view addSubview:self.web];
    self.window.rootViewController = vc;
    [self.window makeKeyAndVisible];

    [self startKeepAlive];
    [self loadPage:@"index" query:nil];

    self.poll = [NSTimer scheduledTimerWithTimeInterval:5.0 target:self selector:@selector(pollSchedule) userInfo:nil repeats:YES];
    return YES;
}

- (void)applicationDidBecomeActive:(UIApplication *)app {
    if (self.pendingWakeQuery) {
        NSString *q = self.pendingWakeQuery;
        self.pendingWakeQuery = nil;
        [self loadPage:@"wake" query:q];
    }
    if (self.keepAlive && !self.keepAlive.playing) [self.keepAlive play];
}

#pragma mark - pages

- (void)loadPage:(NSString *)name query:(NSString *)query {
    NSString *path = [[NSBundle mainBundle] pathForResource:name ofType:@"html" inDirectory:@"www"];
    if (!path) return;
    NSString *url = [[NSURL fileURLWithPath:path] absoluteString];
    if (query.length) url = [url stringByAppendingFormat:@"?%@", query];
    [self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:url]]];
    BOOL wake = [name isEqualToString:@"wake"];
    [UIApplication sharedApplication].idleTimerDisabled = wake;   // screen stays on while the wake page runs
}

#pragma mark - keep-alive audio (silent)

- (NSData *)silentWav {
    const uint32_t rate = 8000, n = 8000;    // 1 s, 8-bit mono, unsigned silence = 0x80
    NSMutableData *d = [NSMutableData data];
    uint32_t chunk = 36 + n, fmtLen = 16, byteRate = rate, dataLen = n;
    uint16_t pcm = 1, ch = 1, align = 1, bits = 8;
    [d appendBytes:"RIFF" length:4]; [d appendBytes:&chunk length:4];
    [d appendBytes:"WAVEfmt " length:8]; [d appendBytes:&fmtLen length:4];
    [d appendBytes:&pcm length:2]; [d appendBytes:&ch length:2];
    [d appendBytes:&rate length:4]; [d appendBytes:&byteRate length:4];
    [d appendBytes:&align length:2]; [d appendBytes:&bits length:2];
    [d appendBytes:"data" length:4]; [d appendBytes:&dataLen length:4];
    NSMutableData *silence = [NSMutableData dataWithLength:n];
    memset(silence.mutableBytes, 0x80, n);
    [d appendData:silence];
    return d;
}

- (void)startKeepAlive {
    AVAudioSession *s = [AVAudioSession sharedInstance];
    [s setCategory:AVAudioSessionCategoryPlayback withOptions:AVAudioSessionCategoryOptionMixWithOthers error:nil];
    [s setActive:YES error:nil];
    self.keepAlive = [[AVAudioPlayer alloc] initWithData:[self silentWav] error:nil];
    self.keepAlive.numberOfLoops = -1;
    [self.keepAlive prepareToPlay];
    [self.keepAlive play];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(audioInterrupted:)
                                                 name:AVAudioSessionInterruptionNotification object:nil];
}

- (void)audioInterrupted:(NSNotification *)n {
    if ([n.userInfo[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue] == AVAudioSessionInterruptionTypeEnded) {
        [[AVAudioSession sharedInstance] setActive:YES error:nil];
        [self.keepAlive play];
    }
}

#pragma mark - schedule (entries: {t,start,end,hard,id}, pushed by the JS core)

- (NSMutableArray *)loadSchedule {
    NSString *json = [[NSUserDefaults standardUserDefaults] stringForKey:@"schedule"];
    if (!json) return [NSMutableArray array];
    id o = [NSJSONSerialization JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
    return [o isKindOfClass:[NSArray class]] ? [o mutableCopy] : [NSMutableArray array];
}

- (void)saveSchedule:(NSArray *)arr {
    NSData *d = [NSJSONSerialization dataWithJSONObject:arr options:0 error:nil];
    if (d) [[NSUserDefaults standardUserDefaults] setObject:[[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding] forKey:@"schedule"];
}

// Polled every 5 s instead of one long timer: robust against clock changes and any sleep drift.
- (void)pollSchedule {
    long long now = (long long)([[NSDate date] timeIntervalSince1970] * 1000.0);
    NSMutableArray *list = [self loadSchedule];
    NSDictionary *due = nil;
    for (NSDictionary *e in list) {
        long long t = [e[@"t"] longLongValue], end = [e[@"end"] longLongValue];
        if (t <= now && end + 60000 >= now && (!due || t < [due[@"t"] longLongValue])) due = e;
    }
    if (due) {
        [list removeObject:due];
        [self saveSchedule:list];
        [self fireWake:due];
    } else if (self.pendingWakeQuery && [UIApplication sharedApplication].applicationState != UIApplicationStateActive) {
        notify_post(SW_WAKE_NOTIFICATION);   // the tweak may not have caught the first one: ask again
    }
}

- (void)fireWake:(NSDictionary *)e {
    NSString *q = [NSString stringWithFormat:@"start=%lld&end=%lld&hard=%d&id=%@",
                   [e[@"start"] longLongValue], [e[@"end"] longLongValue], [e[@"hard"] boolValue] ? 1 : 0,
                   [(e[@"id"] ?: @"alarm") stringByAddingPercentEncodingWithAllowedCharacters:[NSCharacterSet alphanumericCharacterSet]]];
    if ([UIApplication sharedApplication].applicationState == UIApplicationStateActive) {
        [self loadPage:@"wake" query:q];
    } else {
        self.pendingWakeQuery = q;
        notify_post(SW_WAKE_NOTIFICATION);
    }
}

#pragma mark - hardware

- (void)setSystemVolume:(float)v {
    if (!self.volumeView) {
        self.volumeView = [[MPVolumeView alloc] initWithFrame:CGRectMake(-2000, -2000, 10, 10)];
        [self.window.rootViewController.view addSubview:self.volumeView];
    }
    UISlider *slider = nil;
    for (UIView *sub in self.volumeView.subviews) if ([sub isKindOfClass:[UISlider class]]) slider = (UISlider *)sub;
    if (slider) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.2 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{ [slider setValue:v animated:NO]; });
    }
}

- (void)restoreHardware {
    if (self.brightnessSaved) { [UIScreen mainScreen].brightness = self.savedBrightness; self.brightnessSaved = NO; }
    if (self.volumeView) { [self setSystemVolume:self.savedVolume]; }
}

#pragma mark - UIWebViewDelegate: JS -> native via softwake://<name>?a=<arg>

- (BOOL)webView:(UIWebView *)wv shouldStartLoadWithRequest:(NSURLRequest *)req navigationType:(UIWebViewNavigationType)type {
    NSURL *u = req.URL;
    if (![u.scheme isEqualToString:@"softwake"]) return YES;
    NSString *name = u.host, *arg = @"";
    for (NSString *pair in [u.query componentsSeparatedByString:@"&"]) {
        if ([pair hasPrefix:@"a="]) arg = [[pair substringFromIndex:2] stringByRemovingPercentEncoding] ?: @"";
    }
    dispatch_async(dispatch_get_main_queue(), ^{ [self handleCall:name arg:arg]; });
    return NO;
}

- (void)handleCall:(NSString *)name arg:(NSString *)arg {
    if ([name isEqualToString:@"setSchedule"]) {
        [[NSUserDefaults standardUserDefaults] setObject:arg forKey:@"schedule"];
    } else if ([name isEqualToString:@"setBrightness"]) {
        if (!self.brightnessSaved) { self.savedBrightness = [UIScreen mainScreen].brightness; self.brightnessSaved = YES; }
        [UIScreen mainScreen].brightness = MAX(0.0f, MIN(1.0f, [arg floatValue]));
    } else if ([name isEqualToString:@"maxVolume"]) {
        self.savedVolume = [AVAudioSession sharedInstance].outputVolume;
        [self setSystemVolume:1.0f];
    } else if ([name isEqualToString:@"finish"]) {
        [self restoreHardware];
        [self loadPage:@"index" query:nil];
    } else if ([name isEqualToString:@"launchWake"]) {
        id o = [NSJSONSerialization JSONObjectWithData:[arg dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
        if ([o isKindOfClass:[NSDictionary class]]) {
            NSDictionary *e = o;
            [self loadPage:@"wake" query:[NSString stringWithFormat:@"start=%lld&end=%lld&hard=%d&id=test",
                                          [e[@"start"] longLongValue], [e[@"end"] longLongValue], [e[@"hard"] boolValue] ? 1 : 0]];
        }
    }
}

@end
