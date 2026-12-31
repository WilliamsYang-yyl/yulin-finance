// Native macOS declarations used for the cross-build. Runtime implementations
// are supplied exclusively by the system frameworks.
#import <objc/NSObject.h>
#include "ledger.h"
typedef long I;
typedef unsigned long U;
typedef struct { double x,y; } Point;
typedef struct { double w,h; } Size;
typedef struct { Point origin; Size size; } Rect;
#define R(x,y,w,h) ((Rect){{x,y},{w,h}})
@class NSString,NSData,NSURL,NSArray,NSDictionary,NSMenu,NSMenuItem,NSView,WKUserContentController,WKWebView,WKFrameInfo,NSWindow,NSNumber,NSFileHandle,NSHTTPURLResponse,NSError,NSURLSessionDataTask;
@interface NSString:NSObject
+(instancetype)stringWithUTF8String:(const char*)v;
+(instancetype)stringWithFormat:(NSString*)fmt,...;
-(instancetype)initWithData:(NSData*)d encoding:(U)e;
-(const char*)UTF8String __attribute__((objc_returns_inner_pointer));
-(U)length;
-(BOOL)isEqualToString:(NSString*)b;
-(BOOL)hasPrefix:(NSString*)b;
-(BOOL)hasSuffix:(NSString*)b;
-(NSString*)stringByAppendingPathComponent:(NSString*)k;
-(NSString*)stringByAppendingString:(NSString*)k;
-(NSString*)lastPathComponent;
-(NSData*)dataUsingEncoding:(U)e;
-(NSArray*)componentsSeparatedByString:(NSString*)d;
-(NSString*)stringByReplacingOccurrencesOfString:(NSString*)from withString:(NSString*)to;
-(NSString*)substringToIndex:(U)i;
@end
extern NSString *NSHomeDirectory(void);
@interface NSNumber:NSObject
+(instancetype)numberWithBool:(BOOL)b;
+(instancetype)numberWithLongLong:(long long)i;
+(instancetype)numberWithInt:(int)i;
-(long long)longLongValue;
-(BOOL)boolValue;
@end
@interface NSArray:NSObject
+(instancetype)arrayWithObjects:(const id[])o count:(U)n;
-(U)count;
-(id)objectAtIndexedSubscript:(U)i;
-(BOOL)containsObject:(id)o;
@end
@interface NSDictionary:NSObject
+(instancetype)dictionaryWithObjects:(const id[])values forKeys:(const id[])keys count:(U)n;
-(id)objectForKeyedSubscript:(id)k;
@end
@interface NSData:NSObject
-(U)length;
-(NSString*)base64EncodedStringWithOptions:(U)o;
-(BOOL)writeToURL:(NSURL*)a atomically:(BOOL)b;
@end
@interface NSJSONSerialization:NSObject
+(NSData*)dataWithJSONObject:(id)o options:(U)opts error:(NSError**)e;
+(id)JSONObjectWithData:(NSData*)d options:(U)o error:(NSError**)e;
@end
@interface NSURL:NSObject
+(instancetype)fileURLWithPath:(NSString*)path;
+(instancetype)URLWithString:(NSString*)s;
-(NSString*)path;
-(NSString*)absoluteString;
@end
@interface NSBundle:NSObject
+(instancetype)mainBundle;
-(NSString*)resourcePath;
@end
@interface NSOperationQueue:NSObject
+(instancetype)mainQueue;
-(void)addOperationWithBlock:(void(^)(void))f;
@end
@interface NSFileHandle:NSObject
+(instancetype)fileHandleWithNullDevice;
-(void)writeData:(NSData*)d;
-(void)closeFile;
-(NSData*)readDataToEndOfFile;
@end
@interface NSPipe:NSObject
+(instancetype)pipe;
-(NSFileHandle*)fileHandleForWriting;
-(NSFileHandle*)fileHandleForReading;
@end
@interface NSTask:NSObject
-(void)setExecutableURL:(NSURL*)u;
-(void)setArguments:(NSArray*)args;
-(void)setStandardInput:(id)p;
-(void)setStandardOutput:(id)p;
-(void)setStandardError:(id)p;
-(BOOL)launchAndReturnError:(NSError**)e;
-(void)waitUntilExit;
@end
@interface NSMutableURLRequest:NSObject
+(instancetype)requestWithURL:(NSURL*)url;
-(void)setTimeoutInterval:(double)v;
-(void)setHTTPMethod:(NSString*)m;
-(void)setHTTPBody:(NSData*)data;
-(void)setValue:(NSString*)v forHTTPHeaderField:(NSString*)h;
@end
@interface NSURLSessionConfiguration:NSObject
+(instancetype)ephemeralSessionConfiguration;
-(void)setURLCache:(id)v;
-(void)setHTTPCookieStorage:(id)v;
-(void)setHTTPShouldSetCookies:(BOOL)v;
-(void)setURLCredentialStorage:(id)v;
-(void)setTimeoutIntervalForResource:(double)v;
@end
@interface NSURLSessionDataTask:NSObject
-(void)resume;
@end
@interface NSHTTPURLResponse:NSObject
-(I)statusCode;
-(NSURL*)URL;
@end
@interface NSURLSession:NSObject
+(instancetype)sessionWithConfiguration:(NSURLSessionConfiguration*)cfg delegate:(id)del delegateQueue:(NSOperationQueue*)q;
-(NSURLSessionDataTask*)dataTaskWithRequest:(id)req completionHandler:(void(^)(NSData*,NSHTTPURLResponse*,NSError*))block;
-(void)finishTasksAndInvalidate;
@end
@interface NSApplication:NSObject
+(instancetype)sharedApplication;
-(BOOL)setActivationPolicy:(I)policy;
-(void)setDelegate:(id)del;
-(void)setMainMenu:(NSMenu*)menu;
-(void)run;
-(void)activateIgnoringOtherApps:(BOOL)act;
-(void)terminate:(id)sender;
-(void)replyToApplicationShouldTerminate:(BOOL)yes;
@end
@interface NSMenuItem:NSObject
-(instancetype)initWithTitle:(NSString*)title action:(SEL)a keyEquivalent:(NSString*)k;
-(void)setTarget:(id)target;
-(void)setSubmenu:(NSMenu*)m;
+(NSMenuItem*)separatorItem;
@end
@interface NSMenu:NSObject
-(instancetype)initWithTitle:(NSString*)t;
-(NSMenuItem*)addItemWithTitle:(NSString*)title action:(SEL)a keyEquivalent:(NSString*)k;
-(void)addItem:(NSMenuItem*)item;
@end
@interface NSWindow:NSObject
-(instancetype)initWithContentRect:(Rect)frame styleMask:(U)style backing:(U)back defer:(BOOL)defer;
-(void)setTitle:(NSString*)t;
-(void)setMinSize:(Size)size;
-(void)setDelegate:(id)del;
-(void)setContentView:(NSView*)view;
-(void)setReleasedWhenClosed:(BOOL)val;
-(void)setInitialFirstResponder:(id)v;
-(void)center;
-(void)makeKeyAndOrderFront:(id)sender;
@end
@interface NSView:NSObject
-(instancetype)initWithFrame:(Rect)frame;
-(void)addSubview:(NSView*)v;
@end
@interface NSAlert:NSObject
-(void)setMessageText:(NSString*)str;
-(void)setInformativeText:(NSString*)str;
-(id)addButtonWithTitle:(NSString*)title;
-(void)setAccessoryView:(NSView*)v;
-(NSWindow*)window;
-(I)runModal;
@end
@interface NSTextField:NSView
-(NSString*)stringValue;
-(void)setPlaceholderString:(NSString*)str;
-(void)setStringValue:(NSString*)str;
@end
@interface NSSecureTextField:NSTextField
@end
@interface NSTextView:NSView
-(void)setString:(NSString*)s;
-(void)setEditable:(BOOL)v;
-(void)setRichText:(BOOL)v;
-(void)setVerticallyResizable:(BOOL)v;
-(void)setHorizontallyResizable:(BOOL)v;
@end
@interface NSScrollView:NSView
-(void)setDocumentView:(NSView*)v;
-(void)setHasVerticalScroller:(BOOL)b;
@end
@interface NSSavePanel:NSObject
+(instancetype)savePanel;
-(void)setNameFieldStringValue:(NSString*)s;
-(void)setDirectoryURL:(NSURL*)u;
-(I)runModal;
-(NSURL*)URL;
@end
@interface NSOpenPanel:NSSavePanel
+(instancetype)openPanel;
-(void)setAllowsMultipleSelection:(BOOL)multi;
-(NSArray*)URLs;
@end
@interface NSWorkspace:NSObject
+(instancetype)sharedWorkspace;
-(BOOL)openURL:(NSURL*)url;
@end
@interface NSPasteboard:NSObject
+(instancetype)generalPasteboard;
-(I)clearContents;
-(BOOL)setString:(NSString*)str forType:(NSString*)t;
@end
@interface WKWebsiteDataStore:NSObject
+(instancetype)nonPersistentDataStore;
@end
@interface WKWebViewConfiguration:NSObject
-(void)setWebsiteDataStore:(WKWebsiteDataStore*)s;
-(WKUserContentController*)userContentController;
@end
@interface WKUserScript:NSObject
-(instancetype)initWithSource:(NSString*)src injectionTime:(I)t forMainFrameOnly:(BOOL)m;
@end
@interface WKUserContentController:NSObject
-(void)addUserScript:(WKUserScript*)s;
-(void)addScriptMessageHandler:(id)handler name:(NSString*)k;
-(void)removeScriptMessageHandlerForName:(NSString*)k;
@end
@interface WKWebView:NSView
-(instancetype)initWithFrame:(Rect)rect configuration:(WKWebViewConfiguration*)cfg;
-(void)setUIDelegate:(id)d;
-(void)setNavigationDelegate:(id)d;
-(id)loadFileURL:(NSURL*)u allowingReadAccessToURL:(NSURL*)folder;
-(void)evaluateJavaScript:(NSString*)script completionHandler:(void(^)(id,NSError*))handler;
-(WKWebViewConfiguration*)configuration;
-(NSURL*)URL;
@end
@interface WKFrameInfo:NSObject
-(BOOL)isMainFrame;
@end
@interface WKScriptMessage:NSObject
-(WKWebView*)webView;
-(WKFrameInfo*)frameInfo;
-(id)body;
-(NSString*)name;
@end
@interface WKOpenPanelParameters:NSObject
-(BOOL)allowsMultipleSelection;
@end
@interface NSURLRequest:NSObject
-(NSURL*)URL;
@end
@interface WKNavigationAction:NSObject
-(WKFrameInfo*)targetFrame;
-(NSURLRequest*)request;
-(I)navigationType;
@end
