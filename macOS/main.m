#import "kit.h"
#include <regex.h>
#include <sys/file.h>
#include <fcntl.h>

@interface NSImage:NSObject
-(instancetype)initWithContentsOfFile:(NSString*)f;
@end
@interface NSApplication(YYAppearance)
-(void)setApplicationIconImage:(NSImage*)image;
@end
@interface NSUserDefaults:NSObject
+(NSUserDefaults*)standardUserDefaults;
-(NSString*)stringForKey:(NSString*)key;
-(void)setObject:(id)value forKey:(NSString*)key;
@end
static NSString *const themePreference = @"YYAppearanceTheme";
static void updateDockIcon(NSString *s){
  NSString *name=[s isEqualToString:@"C"]?@"YY-C.png":[s isEqualToString:@"D"]?@"YY-D.png":[s isEqualToString:@"B"]?@"YY-B.png":@"YY-A.png";
  NSImage *img=[[NSImage alloc]initWithContentsOfFile:[[[NSBundle mainBundle]resourcePath]stringByAppendingPathComponent:name]];
  if(img)[[NSApplication sharedApplication] setApplicationIconImage:img];
}

static NSString *res(NSString *file){return [[[NSBundle mainBundle]resourcePath]stringByAppendingPathComponent:file];}
static NSString *str(const char *s){return [NSString stringWithUTF8String:s];}
static BOOL type(id x,Class cls){return x && [x isKindOfClass:cls];}
static NSData*json(id o){return [NSJSONSerialization dataWithJSONObject:o options:0 error:NULL];}
static NSString*text(NSData*d){return d?[[NSString alloc]initWithData:d encoding:4]:nil;}
static id parse(NSData*d){return d&&[d length]?[NSJSONSerialization JSONObjectWithData:d options:0 error:NULL]:nil;}
static NSAlert*alert(NSString*title,NSString*detail,NSString*accept){
 NSAlert*a=[NSAlert new];[a setMessageText:title];[a setInformativeText:detail?:@""];
 [a addButtonWithTitle:accept?@"取消":@"好"];if(accept)[a addButtonWithTitle:accept];return a;
}
static void notice(NSString*s){[alert(@"岁余",s,nil) runModal];}
static BOOL ask(NSString*s){return [alert(@"岁余",s,@"确认")runModal]==1001;}
static BOOL testRE(NSString *s,const char*pattern){
 if(!type(s,[NSString class])||strlen([s UTF8String])!=[[s dataUsingEncoding:4]length])return NO;
 regex_t patternObj;if(regcomp(&patternObj,pattern,REG_EXTENDED|REG_NOSUB))return NO;
 int match=regexec(&patternObj,[s UTF8String],0,NULL,0);regfree(&patternObj);return !match;
}
static BOOL pair(NSString*n,NSString*money,BOOL missing,long long*t){
 if(missing)return [n isEqualToString:@"-"]&&[money isEqualToString:@"-"];
 if(!testRE(n,"^(0|[1-9][0-9]{0,9})$")||!testRE(money,"^(0|[1-9][0-9]{0,9})[.][0-9]{2}$"))return NO;
 t[0]+=atoll([n UTF8String]);t[1]+=atoll([[money stringByReplacingOccurrencesOfString:@"." withString:@""] UTF8String]);return YES;
}
static BOOL validReport(NSString*summary){
 if(!type(summary,[NSString class])||[[summary dataUsingEncoding:4]length]>16384)return NO;
 NSArray *lines=[summary componentsSeparatedByString:@"\n"];
 NSArray *cats=[@"待分类 住房相关 餐饮 咖啡茶饮 打车 公共交通与用车 旅行住宿 超市便利 购物 数字消费 游戏娱乐 休闲运动 医疗健康 通信缴费 学习求职 生活服务 工作垫付 其他已确认" componentsSeparatedByString:@" "];
 if([lines count]<5||[lines count]>4+[cats count]||![lines[3] isEqualToString:@"类别 | 本期笔数 | 本期金额 | 上期笔数 | 上期金额"])return NO;
 NSArray *scope=[lines[0]componentsSeparatedByString:@" | "];
 if([scope count]!=5||![scope[0]isEqualToString:@"时段"]||
  !([scope[1]isEqualToString:@"全部年份"]||testRE(scope[1],"^20[0-9]{2}(-(0[1-9]|1[0-2]))?$"))||
  ![@[@"全部渠道",@"微信支付",@"支付宝",@"银行"]containsObject:scope[2]]||
  ![@[@"含住房",@"不含住房"]containsObject:scope[3]]||
  !([scope[4]isEqualToString:@"全部金额"]||testRE(scope[4],"^(>=|<)(0|[1-9][0-9]{0,9})[.][0-9]{2}$")))return NO;
 long long total[4]={0},actual[4]={0};unsigned seen=0;
 BOOL missing=[lines[2] isEqualToString:@"上期 | - | -"];
 for(U i=1;i<[lines count];i++){
  if(i==3)continue;NSArray*f=[lines[i]componentsSeparatedByString:@" | "];
  if(i<3){if([f count]!=3||![f[0]isEqualToString:i==1?@"本期":@"上期"]||!pair(f[1],f[2],i==2&&missing,total+2*(i-1)))return NO;}
  else{
   if([f count]!=5||!pair(f[1],f[2],NO,actual)||!pair(f[3],f[4],missing,actual+2))return NO;
   U k=0;while(k<[cats count]&&![cats[k]isEqualToString:f[0]])k++;
   if(k==[cats count]||(seen&(1u<<k)))return NO;seen|=1u<<k;
  }
 }
 return !memcmp(total,actual,sizeof total);
}
static NSMenu*sub(NSMenu*bar,NSString*name){
 NSMenu*m=[[NSMenu alloc]initWithTitle:name];NSMenuItem*b=[bar addItemWithTitle:name action:NULL keyEquivalent:@""];[b setSubmenu:m];return m;
}
static NSString*toJS(id content){
 NSString*encoded=[json(content)base64EncodedStringWithOptions:0];
 return [NSString stringWithFormat:@"JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('%@'),c=>c.charCodeAt(0))))",encoded];
}
static void callback(WKWebView*w,NSString*method,NSArray*values){
 NSString*call=[NSString stringWithFormat:@"void window.%@(...%@)",method,toJS(values)];
 [w evaluateJavaScript:call completionHandler:nil];
}
static NSDictionary *failure(NSString*err){return @{@"ok":@NO,@"error":err};}
static NSDictionary *localTask(NSString*op,NSDictionary*body){
 BOOL verify=[op isEqualToString:@"verifyLedger"],status=[op isEqualToString:@"codexStatus"];
 NSString*path=res(verify?@"verify_ledger.py":@"codex_review.py");
 NSData *input=verify?json(body[@"params"]):[(status?@"":body[@"summary"])dataUsingEncoding:4];
 if(!input||[input length]>(verify?4096:16384))return failure(@"本地核验参数无效。");
 if(access("/usr/bin/python3",X_OK))return failure(@"未检测到 Python 3。你仍可使用本机分析或 OpenAI API。");
 NSTask*task=[NSTask new];NSPipe*in=[NSPipe pipe],*out=[NSPipe pipe];
 [task setExecutableURL:[NSURL fileURLWithPath:@"/usr/bin/python3"]];
 [task setArguments:status?@[@"-I",@"-B",@"-X",@"utf8",path,@"--status"]:@[@"-I",@"-B",@"-X",@"utf8",path]];
 [task setStandardInput:in];[task setStandardOutput:out];[task setStandardError:[NSFileHandle fileHandleWithNullDevice]];
 if(![task launchAndReturnError:NULL])return failure(@"本地分析组件未启动，请检查 Python 3 环境。");
 @try{
  [[in fileHandleForWriting]writeData:input];[[in fileHandleForWriting]closeFile];
  NSData*answer=[[out fileHandleForReading]readDataToEndOfFile];[task waitUntilExit];
  NSDictionary*o=[answer length]<262144?parse(answer):nil;
  if(type(o,[NSDictionary class])&&type(o[@"ok"],[NSNumber class]))return o;
 }@catch(id error){}
 return failure(@"未得到本地结果，请检查系统 Python 3 是否可用。");
}
@interface YYDesktop:NSObject{
 NSApplication*app;NSWindow*win;WKWebView*web;NSURL*page;NSOperationQueue*worker;
 BOOL saving,online,quitting,restoring; long long rev;int lockfd;
}
@end
@implementation YYDesktop
-(void)makeMenus{
 NSMenu*b=[NSMenu new],*m=sub(b,@"岁余");
 [m addItemWithTitle:@"关于岁余" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
 [m addItem:[NSMenuItem separatorItem]];
 [m addItemWithTitle:@"隐藏岁余" action:@selector(hide:) keyEquivalent:@"h"];
 [m addItemWithTitle:@"退出岁余" action:@selector(terminate:) keyEquivalent:@"q"];
 m=sub(b,@"账本");
 [[m addItemWithTitle:@"打开本地账本文件夹" action:@selector(reveal:) keyEquivalent:@""] setTarget:self];
 [[m addItemWithTitle:@"从自动备份恢复…" action:@selector(restore:) keyEquivalent:@""] setTarget:self];
 [m addItemWithTitle:@"关闭窗口" action:@selector(performClose:) keyEquivalent:@"w"];
 m=sub(b,@"编辑");
 [m addItemWithTitle:@"撤销" action:@selector(undo:) keyEquivalent:@"z"];
 [m addItemWithTitle:@"重做" action:@selector(redo:) keyEquivalent:@"Z"];
 [m addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
 [m addItemWithTitle:@"复制" action:@selector(copy:) keyEquivalent:@"c"];
 [m addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
 [m addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];
 m=sub(b,@"窗口");
 [m addItemWithTitle:@"最小化" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
 [m addItemWithTitle:@"缩放" action:@selector(performZoom:) keyEquivalent:@""];
 [app setMainMenu:b];
}
-(BOOL)loadLedgerView{
 char *buf=snapshot();if(!buf)return NO;
 NSString*raw=str(buf);free(buf);rev=revision(book);if(!raw||rev<0)return NO;
 NSString*encoded=[[raw dataUsingEncoding:4]base64EncodedStringWithOptions:0];
 NSString*js=[NSString stringWithFormat:@"window.__YY_OPEN__=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('%@'),c=>c.charCodeAt(0))));",encoded];
 NSString*theme=[[NSUserDefaults standardUserDefaults] stringForKey:themePreference];
 updateDockIcon(theme);
 js=[js stringByAppendingString:([theme isEqualToString:@"C"] ? @"window.__YY_THEME__='C';" : [theme isEqualToString:@"D"] ? @"window.__YY_THEME__='D';" : [theme isEqualToString:@"B"] ? @"window.__YY_THEME__='B';" : @"window.__YY_THEME__='A';")];
 WKWebViewConfiguration*cfg=[WKWebViewConfiguration new];[cfg setWebsiteDataStore:[WKWebsiteDataStore nonPersistentDataStore]];
 WKUserContentController*bus=[cfg userContentController];[bus addUserScript:[[WKUserScript alloc]initWithSource:js injectionTime:0 forMainFrameOnly:YES]];
 [bus addScriptMessageHandler:self name:@"ledger"];[[[web configuration]userContentController]removeScriptMessageHandlerForName:@"ledger"];
 web=[[WKWebView alloc]initWithFrame:R(0,0,1200,790) configuration:cfg];
 [web setNavigationDelegate:self];[web setUIDelegate:self];[win setContentView:web];
 return [web loadFileURL:page allowingReadAccessToURL:[NSURL fileURLWithPath:res(@"web")]]!=nil;
}
-(void)applicationDidFinishLaunching:(id)note{
 worker=[NSOperationQueue new];app=[NSApplication sharedApplication];
 page=[NSURL fileURLWithPath:res(@"web/index.html")];
 const char*home=[NSHomeDirectory()UTF8String];
 if(!home||access([[page path]UTF8String],R_OK)||!openLedger(home)){
  notice(@"无法打开账本或创建升级前备份。请退出旧版并检查本地账本目录与可用空间。");[app terminate:nil];return;
 }
 char file[PATH_MAX];snprintf(file,sizeof file,"%s/.yy.lock",base);
 lockfd=open(file,O_CREAT|O_RDWR|O_NOFOLLOW,0600);
 if(lockfd<0||flock(lockfd,LOCK_EX|LOCK_NB)){notice(@"此账本已由其他窗口打开，请退出旧窗口再试。");[app terminate:nil];return;}
 [self makeMenus];
 win=[[NSWindow alloc]initWithContentRect:R(0,0,1200,790) styleMask:15 backing:2 defer:NO];
 [win setTitle:@"岁余 · Year by Year"];[win setMinSize:(Size){850,570}];[win setReleasedWhenClosed:NO];[win setDelegate:self];[win center];
 if(![self loadLedgerView]){web=nil;notice(@"未能载入本地账本，已停止写入。");[app terminate:nil];return;}
 [win makeKeyAndOrderFront:nil];[app activateIgnoringOtherApps:YES];
}
-(void)reveal:(id)sender{[[NSWorkspace sharedWorkspace]openURL:[NSURL fileURLWithPath:str(base)]];}
-(void)restore:(id)sender{
 if(saving||online||restoring||quitting){notice(@"请先等待保存或复盘完成。");return;}
 restoring=YES;
 [web evaluateJavaScript:@"window.yyCanClose()" completionHandler:^(id ok,NSError*error){
  self->restoring=NO;
  if(error||![ok boolValue]||self->saving){notice(@"请先导出未保存的更改。");return;}
  NSOpenPanel*p=[NSOpenPanel openPanel];[p setDirectoryURL:[NSURL fileURLWithPath:str(base)]];
  if([p runModal]!=1)return;
  NSString*f=[[p URL]path];
  if(!ask(@"当前数据将恢复为所选快照。此操作会改变当前账本，请先备份。"))return;
  int r=restoreLedger(self->rev,[f UTF8String]);
  if(!r||![self loadLedgerView])notice(@"无法恢复。请从本机 Backups 或 Before-Upgrade 文件夹选择完整的账本备份。");
  else if(r==2)notice(@"已恢复，但未能创建本次自动备份。");
 }];
}
-(BOOL)windowShouldClose:(id)sender{[app terminate:nil];return NO;}
-(U)applicationShouldTerminate:(id)sender{
 if(!web)return 1;
 if(saving||restoring||quitting){notice(@"账本正在保存，请稍后退出。");return 0;}
 quitting=YES;
 [web evaluateJavaScript:@"window.yyCanClose?.()??false" completionHandler:^(id ok,NSError*error){
  self->quitting=NO;
  BOOL ready=!self->saving&&!error&&type(ok,[NSNumber class])&&[ok boolValue];
  if(!ready&&!self->saving)ready=ask(@"账本可能有未保存的修改，仍然退出？");
  [self->app replyToApplicationShouldTerminate:ready];
 }];
 return 2;
}
-(void)webView:(WKWebView*)w decidePolicyForNavigationAction:(WKNavigationAction*)a decisionHandler:(void(^)(I))reply{
 reply((w==web&&[[a targetFrame]isMainFrame]&&[[[[a request]URL]absoluteString]isEqual:[page absoluteString]]&&[a navigationType]==-1)?1:0);
}
-(void)webViewWebContentProcessDidTerminate:(WKWebView*)w{if(w==web)notice(@"请重开岁余以恢复已保存账本。");}
-(void)webView:(WKWebView*)w runOpenPanelWithParameters:(WKOpenPanelParameters*)params initiatedByFrame:(WKFrameInfo*)frame completionHandler:(void(^)(NSArray*))reply{
 if(w!=web||![frame isMainFrame]){reply(nil);return;}
 NSOpenPanel*p=[NSOpenPanel openPanel];[p setAllowsMultipleSelection:[params allowsMultipleSelection]];reply([p runModal]==1?[p URLs]:nil);
}
-(void)webView:(WKWebView*)w runJavaScriptAlertPanelWithMessage:(NSString*)msg initiatedByFrame:(WKFrameInfo*)frame completionHandler:(void(^)(void))reply{notice(msg);reply();}
-(void)webView:(WKWebView*)w runJavaScriptConfirmPanelWithMessage:(NSString*)msg initiatedByFrame:(WKFrameInfo*)frame completionHandler:(void(^)(BOOL))reply{reply(ask(msg));}
-(void)webView:(WKWebView*)w runJavaScriptTextInputPanelWithPrompt:(NSString*)prompt defaultText:(NSString*)d initiatedByFrame:(WKFrameInfo*)f completionHandler:(void(^)(NSString*))reply{
 NSAlert*a=alert(@"岁余",prompt,@"确定");NSTextField*t=[[NSTextField alloc]initWithFrame:R(0,0,400,25)];[t setStringValue:d?:@""];[a setAccessoryView:t];reply([a runModal]==1001?[t stringValue]:nil);
}
-(void)URLSession:(NSURLSession*)s task:(id)t willPerformHTTPRedirection:(id)resp newRequest:(id)request completionHandler:(void(^)(id))completion{completion(nil);}
-(void)model:(BOOL)api ticket:(NSNumber*)ticket body:(NSDictionary*)b{
 NSString*summary=b[@"summary"];
 WKWebView*w=web;
 void (^done)(BOOL,NSString*,BOOL)=^(BOOL ok,NSString*msg,BOOL cancelled){
  self->online=NO;if(w!=self->web)return;
  if(api)callback(w,@"yyReviewDone",@[ticket,msg,@(ok)]);
  else callback(w,@"yyLocalDone",@[@"codexReview",ticket,@{@"ok":@(ok),@"text":ok?msg:@"",@"error":ok?@"":msg,@"cancelled":@(cancelled)}]);
 };
 if(online){if(api)callback(w,@"yyReviewDone",@[ticket,@"已有复盘任务正在运行。",@NO]);else callback(w,@"yyLocalDone",@[@"codexReview",ticket,failure(@"已有复盘任务正在运行。")]);return;}
 online=YES;
 if(!validReport(summary)){done(NO,@"复盘仅接受应用生成且合计一致的分类汇总。",NO);return;}
 NSAlert*a=alert(api?@"使用 OpenAI API 解读？":@"使用 Codex 解读？",
 api?@"确认后将下方汇总及复盘指令发送至 OpenAI。API 单独计费，密钥只用于本次请求。":@"确认后使用本机已登录的 Codex，将下方汇总及复盘指令发送至 OpenAI，消耗 Codex 用量。",@"确认发送并分析");
 NSView*acc=[[NSView alloc]initWithFrame:R(0,0,480,api?365:300)];
 NSScrollView*scroll=[[NSScrollView alloc]initWithFrame:R(0,api?65:0,480,300)];
 NSTextView*preview=[[NSTextView alloc]initWithFrame:R(0,0,455,640)];
 [preview setEditable:NO];[preview setRichText:NO];[preview setString:summary];[preview setVerticallyResizable:YES];[preview setHorizontallyResizable:NO];[scroll setHasVerticalScroller:YES];[scroll setDocumentView:preview];[acc addSubview:scroll];
 NSTextField*model=nil;NSSecureTextField*secret=nil;
 if(api){
  model=[[NSTextField alloc]initWithFrame:R(0,32,480,25)];[model setStringValue:@"gpt-4.1-mini"];[model setPlaceholderString:@"模型名"];
  secret=[[NSSecureTextField alloc]initWithFrame:R(0,0,480,25)];[secret setPlaceholderString:@"OpenAI API 密钥 · 仅本次使用"];
  [acc addSubview:model];[acc addSubview:secret];
 }
 [a setAccessoryView:acc];if(api)[[a window]setInitialFirstResponder:secret];
 if([a runModal]!=1001){[secret setStringValue:@""];done(NO,@"",YES);return;}
 if(!api){
  [worker addOperationWithBlock:^{
   NSDictionary*r=localTask(@"codexReview",b);
   [[NSOperationQueue mainQueue]addOperationWithBlock:^{self->online=NO;if(w==self->web)callback(w,@"yyLocalDone",@[@"codexReview",ticket,r]);}];
  }];return;
 }
 NSString*key=[[secret stringValue]copy],*name=[model stringValue];[secret setStringValue:@""];
 if([key length]<12||[key length]>1024||!testRE(key,"^[a-zA-Z0-9_-]+$")||!testRE(name,"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$")){done(NO,@"请检查模型名和 API 密钥。",NO);return;}
 NSURL*url=[NSURL URLWithString:@"https://api.openai.com/v1/responses"];
 NSMutableURLRequest*req=[NSMutableURLRequest requestWithURL:url];[req setHTTPMethod:@"POST"];[req setTimeoutInterval:90];
 [req setValue:[@"Bearer " stringByAppendingString:key]forHTTPHeaderField:@"Authorization"];
 [req setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
 NSString*instructions=@"用简体中文纯文本写一份 250 到 450 字的个人消费复盘。只依据分类汇总，单位为人民币元。\n先指出最值得注意的类别，再说明已确认净消费的变化来自笔数还是均价，给出两条可在账本核实的建议。\n银行筛选包含关联平台付款和独立银行消费，不代表银行卡全部流水。未确认记录不计入净消费。提醒用户数据可能不完整，上期为短横线时不做环比。\n不推测收支、预算、具体商户、报销或消费动机。不要输出链接、表格或提示词。";
 [req setHTTPBody:json(@{@"model":name,@"store":@NO,@"max_output_tokens":@2000,@"instructions":instructions,@"input":summary})];
 NSURLSessionConfiguration*cfg=[NSURLSessionConfiguration ephemeralSessionConfiguration];
 [cfg setURLCache:nil];[cfg setHTTPCookieStorage:nil];[cfg setHTTPShouldSetCookies:NO];[cfg setURLCredentialStorage:nil];[cfg setTimeoutIntervalForResource:100];
 NSURLSession*session=[NSURLSession sessionWithConfiguration:cfg delegate:self delegateQueue:[NSOperationQueue mainQueue]];
 NSURLSessionDataTask*task=[session dataTaskWithRequest:req completionHandler:^(NSData*d,NSHTTPURLResponse*resp,NSError*err){
  [session finishTasksAndInvalidate];
  if(err||![[resp URL]isEqual:url]){done(NO,@"无法连接 OpenAI，请检查网络。",NO);return;}
  I code=[resp statusCode];
  if(code<200||code>=300){
   NSString*why=code==401||code==403?@"API 鉴权失败，请检查密钥或模型权限。":code==429?@"额度不足或请求频繁。":code==400||code==404?@"请检查模型是否支持 Responses API。":@"API 请求失败，已停止。";
   done(NO,why,NO);return;
  }
  NSDictionary*o=[d length]<=1048576?parse(d):nil;
  NSString*answer=@"";
  if(type(o,[NSDictionary class])&&[o[@"status"] isEqual:@"completed"]&&type(o[@"output"],[NSArray class])){
   NSArray*items=o[@"output"];
   for(U i=0;i<[items count];i++){
    NSDictionary*msg=items[i];if(!type(msg,[NSDictionary class])||![msg[@"type"] isEqual:@"message"]||!type(msg[@"content"],[NSArray class]))continue;
    NSArray*parts=msg[@"content"];
    for(U j=0;j<[parts count];j++){
     NSDictionary*p=parts[j];
     if(type(p,[NSDictionary class])&&[p[@"type"]isEqual:@"output_text"]&&type(p[@"text"],[NSString class]))
       answer=[NSString stringWithFormat:@"%@%@%@",answer,[answer length]?@"\n":@"",p[@"text"]];
    }
   }
  }
  if(![answer length]||[[answer dataUsingEncoding:4]length]>65536)done(NO,@"没有收到完整的文字复盘，请重试。",NO);
  else done(YES,answer,NO);
 }];
 [task resume];
}
-(void)userContentController:(WKUserContentController*)ctrl didReceiveScriptMessage:(WKScriptMessage*)msg{
 if([msg webView]!=web||![[msg frameInfo]isMainFrame]||![[msg name]isEqual:@"ledger"]||![[[web URL]absoluteString]isEqual:[page absoluteString]]||!type([msg body],[NSDictionary class]))return;
 NSDictionary*b=[msg body];NSString*act=b[@"action"];WKWebView*w=web;
 if([act isEqual:@"theme"]){
  id selected=b[@"theme"];
  if(type(selected,[NSString class])&&([selected isEqualToString:@"A"]||[selected isEqualToString:@"B"]||[selected isEqualToString:@"C"]||[selected isEqualToString:@"D"])){
   [[NSUserDefaults standardUserDefaults] setObject:selected forKey:themePreference];
   updateDockIcon(selected);
  }
  return;
 }
 if([act isEqual:@"save"]){
  if(saving||restoring||!type(b[@"db"],[NSDictionary class])||!type(b[@"rows"],[NSArray class])||!type(b[@"rev"],[NSNumber class])){
   callback(w,@"yySaved",@[failure(@"未保存，请先导出备份再重试。")]);return;
  }
  saving=YES;
  [worker addOperationWithBlock:^{
   NSString*doc=text(json(b[@"db"])),*rows=text(json(b[@"rows"]));
   long long previous=[b[@"rev"]longLongValue];
   int status=commitLedger(previous,[doc UTF8String],[rows UTF8String]);
   [[NSOperationQueue mainQueue]addOperationWithBlock:^{
    self->saving=NO;if(w!=self->web)return;
    if(status)self->rev=previous+1;
    NSDictionary*r=status?@{@"ok":@YES,@"rev":@(self->rev),@"warning":status==2?@"已保存，但自动备份失败。请导出 JSON 备份。":@""}:failure(@"账本已变更或写入失败。请导出备份，退出并重新打开岁余。");
    callback(w,@"yySaved",@[r]);
   }];
  }];return;
 }
 if([act isEqual:@"copy"]&&type(b[@"text"],[NSString class])){
  NSPasteboard*board=[NSPasteboard generalPasteboard];[board clearContents];[board setString:b[@"text"]forType:@"public.utf8-plain-text"];return;
 }
 if([act isEqual:@"download"]&&type(b[@"name"],[NSString class])&&type(b[@"text"],[NSString class])){
  NSString*n=[b[@"name"]lastPathComponent];
  if(!([n hasSuffix:@".csv"]||[n hasSuffix:@".json"]||[n hasSuffix:@".txt"]||[n hasSuffix:@".md"]))return;
  NSSavePanel*p=[NSSavePanel savePanel];[p setNameFieldStringValue:n];if([p runModal]==1&&![[b[@"text"]dataUsingEncoding:4]writeToURL:[p URL]atomically:YES])notice(@"导出失败，请检查目录和磁盘空间。");return;
 }
 NSNumber*t=b[@"ticket"];if(!type(t,[NSNumber class]))return;
 if([act isEqual:@"review"]||[act isEqual:@"codexReview"]){[self model:[act isEqual:@"review"] ticket:t body:b];return;}
 if([act isEqual:@"codexStatus"]||([act isEqual:@"verifyLedger"]&&type(b[@"params"],[NSDictionary class]))){
  [worker addOperationWithBlock:^{
   NSDictionary*r=localTask(act,b);
   [[NSOperationQueue mainQueue]addOperationWithBlock:^{if(w==self->web)callback(w,@"yyLocalDone",@[act,t,r]);}];
  }];
 }
}
@end
int main(void){
 umask(077);
 @autoreleasepool{
  NSApplication*a=[NSApplication sharedApplication];
  [a setActivationPolicy:0];
  __attribute__((objc_precise_lifetime)) YYDesktop*delegate=[YYDesktop new];
  [a setDelegate:delegate];[a run];
  if(book)sqlite3_close(book);
 }
 return 0;
}
