#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <stdint.h>
#include <unistd.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <errno.h>
#include <limits.h>
#include <dirent.h>
#include <time.h>
#include <stdarg.h>
typedef struct sqlite3 sqlite3;
typedef struct sqlite3_stmt ST;
typedef struct sqlite3_backup BAK;
extern int sqlite3_open_v2(const char*,sqlite3**,int,const char*);
extern int sqlite3_close(sqlite3*);
extern int sqlite3_busy_timeout(sqlite3*,int);
extern int sqlite3_exec(sqlite3*,const char*,int(*)(void*,int,char**,char**),void*,char**);
extern int sqlite3_prepare_v2(sqlite3*,const char*,int,ST**,const char**);
extern int sqlite3_bind_text(ST*,int,const char*,int,void(*)(void*));
extern int sqlite3_bind_int64(ST*,int,int64_t);
extern int sqlite3_step(ST*);
extern int64_t sqlite3_column_int64(ST*,int);
extern const unsigned char *sqlite3_column_text(ST*,int);
extern int sqlite3_finalize(ST*);
extern int sqlite3_changes(sqlite3*);
extern BAK *sqlite3_backup_init(sqlite3*,const char*,sqlite3*,const char*);
extern int sqlite3_backup_step(BAK*,int);
extern int sqlite3_backup_finish(BAK*);
extern const char *sqlite3_errmsg(sqlite3*);
#define SROW 100
#define SDONE 101
static sqlite3 *book;
static char base[PATH_MAX];
static int secureFile(const char *name,int folder){
 struct stat st;
 if(lstat(name,&st)!=0) return errno==ENOENT;
 return (folder?S_ISDIR(st.st_mode):S_ISREG(st.st_mode)) && st.st_uid==getuid();
}
static int mkdirSafe(const char *name){
 return secureFile(name,1)&&(mkdir(name,0700)==0||errno==EEXIST)&&secureFile(name,1);
}
static int connectDB(const char* path,sqlite3 **target,int ro){
 if(!secureFile(path,0)||sqlite3_open_v2(path,target,(ro?1:6)|0x10000|0x01000000,0))return 0;
 sqlite3_busy_timeout(*target,3000);
 return sqlite3_exec(*target,"PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;",0,0,0)==0;
}
static int sql(sqlite3 *db,const char* s){return sqlite3_exec(db,s,0,0,0)==0;}
static long long number(sqlite3* db,const char* s){
 ST*t=0;long long val=-1;
 if(!sqlite3_prepare_v2(db,s,-1,&t,0)&&sqlite3_step(t)==SROW) val=sqlite3_column_int64(t,0);
 sqlite3_finalize(t);return val;
}
static long long revision(sqlite3*db){return number(db,"SELECT COALESCE(MAX(rev),0) FROM ledger");}
static int validDB(sqlite3*db){
 return number(db,"SELECT count(*) FROM pragma_quick_check WHERE quick_check='ok'")==1 && number(db,"SELECT COUNT(*) FROM ledger WHERE id=1 AND json_type(document,'$.adds')='array' AND json_type(document,'$.rules')='array' AND json_type(document,'$.changes')='object'")==1;
}
static char *snapshot(void){
 ST*t=0;char *out=0;
 if(!sqlite3_prepare_v2(book,"SELECT json_object('rev',rev,'db',json(document)) FROM ledger WHERE id=1",-1,&t,0)){
  int code=sqlite3_step(t);
  if(code==SDONE)out=strdup("{\"rev\":0,\"db\":null}");
  if(code==SROW&&sqlite3_column_text(t,0))out=strdup((const char*)sqlite3_column_text(t,0));
 }
 sqlite3_finalize(t);return out;
}
static int archive(int pinned){
 char dir[PATH_MAX],tmp[PATH_MAX],dest[PATH_MAX];sqlite3*copy=0;
 long long rev=revision(book);
 if(rev<0)return 0;
 snprintf(dir,sizeof dir,"%s/%s",base,pinned?"Before-Upgrade":"Backups");
 if(!mkdirSafe(dir))return 0;
 if(pinned)snprintf(dest,sizeof dest,"%s/ledger-%lld-%08X-%04X-%04X-%04X-%08X%04X.sqlite",dir,rev,arc4random(),arc4random()&65535,arc4random()&65535,arc4random()&65535,arc4random(),arc4random()&65535);
 else snprintf(dest,sizeof dest,"%s/ledger-%016lld.sqlite",dir,rev);
 snprintf(tmp,sizeof tmp,"%s/.pending-XXXXXX",dir);
 int fd=mkstemp(tmp);if(fd<0)return 0;close(fd);
 int ok=connectDB(tmp,&copy,0);
 if(ok){
  BAK*t=sqlite3_backup_init(copy,"main",book,"main");
  if(!t)ok=0;else{
   int z=sqlite3_backup_step(t,-1);
   ok=sqlite3_backup_finish(t)==0&&z==SDONE&&validDB(copy)&&revision(copy)==rev;
  }
 }
 if(copy)sqlite3_close(copy);
 if(!ok||link(tmp,dest)!=0){unlink(tmp);return 0;}
 unlink(tmp);
 if(!pinned){
  DIR*d=opendir(dir); if(!d)return 1;
  struct dirent*e;
  while((e=readdir(d))){
   const char*n=e->d_name;
   if(strlen(n)==30&&!strncmp(n,"ledger-",7)&&!strcmp(n+23,".sqlite")&&strspn(n+7,"0123456789")==16&&atoll(n+7)<=rev-8){
    char path[PATH_MAX];snprintf(path,sizeof path,"%s/%s",dir,n);if(secureFile(path,0))unlink(path);
   }
  }closedir(d);
 }
 return 1;
}
static int openLedger(const char*home){
 if(!home||strlen(home)>sizeof base-180)return 0;
 snprintf(base,sizeof base,"%s/Library/Application Support/YearByYearOpen",home);
 char path[PATH_MAX];snprintf(path,sizeof path,"%s/ledger.sqlite",base);
 char support[PATH_MAX];snprintf(support,sizeof support,"%s/Library/Application Support",home);
 if(!mkdirSafe(support)||!mkdirSafe(base)||!connectDB(path,&book,0))return 0;
 if(number(book,"SELECT json_valid('{}')")!=1)return 0;
 long long n=number(book,"SELECT COUNT(*) FROM sqlite_master WHERE name='ledger' AND type='table'");
 if(n<0)return 0;
 if(n&&revision(book)!=0){
  if(!validDB(book))return 0;
  if(number(book,"SELECT count(*) FROM sqlite_master WHERE type='table' AND name='yy_v14'")==0&&!archive(1))return 0;
 }
 return sql(book,"PRAGMA synchronous=FULL;PRAGMA fullfsync=ON;BEGIN IMMEDIATE;"
 "CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY CHECK(id=1),rev INTEGER NOT NULL,document TEXT NOT NULL);"
 "CREATE TABLE IF NOT EXISTS transactions(id TEXT PRIMARY KEY NOT NULL,source TEXT NOT NULL,time TEXT NOT NULL,kind INTEGER NOT NULL,merchant TEXT NOT NULL,gross INTEGER NOT NULL CHECK(gross>=0),refund INTEGER NOT NULL CHECK(refund>=0 AND refund<=gross),category TEXT NOT NULL,origin TEXT NOT NULL);"
 "CREATE INDEX IF NOT EXISTS idx_source_time ON transactions(source,time);CREATE TABLE IF NOT EXISTS yy_v14(id INTEGER PRIMARY KEY);COMMIT;");
}
static int bindExec(const char *query,const char *txt,long long newRev){
 ST*t=0;int good=0;
 if(!sqlite3_prepare_v2(book,query,-1,&t,0)&&!sqlite3_bind_text(t,1,txt,-1,0)&&
    (newRev<0||!sqlite3_bind_int64(t,2,newRev))) good=sqlite3_step(t)==SDONE;
 sqlite3_finalize(t);return good;
}
static int commitLedger(long long rev,const char*doc,const char*rows){
 if(!doc||!rows||rev<0||!sql(book,"BEGIN IMMEDIATE"))return 0;
 int ok=revision(book)==rev&&bindExec(
  "INSERT OR REPLACE INTO ledger(id,rev,document) SELECT 1,?2,?1 WHERE json_type(?1,'$.adds')='array' AND json_type(?1,'$.changes')='object' AND json_type(?1,'$.rules')='array'",doc,rev+1)
  &&sqlite3_changes(book)==1&&sql(book,"DELETE FROM transactions")
  &&bindExec("INSERT INTO transactions(id,source,time,kind,merchant,gross,refund,category,origin) SELECT json_extract(value,'$.id'),json_extract(value,'$.source'),json_extract(value,'$.time'),json_extract(value,'$.kind'),json_extract(value,'$.merchant'),json_extract(value,'$.gross'),json_extract(value,'$.refund'),json_extract(value,'$.category'),json_extract(value,'$.origin') FROM json_each(?1)",rows,-1)
  &&number(book,"SELECT count(*) FROM transactions")>=number(book,"SELECT json_array_length(document,'$.adds') FROM ledger WHERE id=1")
  &&number(book,"SELECT COUNT(*) FROM transactions WHERE source NOT IN ('wechat','alipay','bank') OR gross<0 OR refund<0 OR refund>gross OR typeof(gross)<>'integer' OR typeof(refund)<>'integer' OR (source='bank' AND (length(id)<>14 OR substr(id,1,1)<>'b' OR length(time)<>16 OR substr(time,11)<>' 00:00' OR kind NOT IN(0,4,5,6,7)))")==0;
 if(!ok||!sql(book,"COMMIT")){sql(book,"ROLLBACK");return 0;}
 return archive(0)?1:2;
}
static int restoreLedger(long long expected,const char*path){
 if(!path||revision(book)!=expected||strncmp(path,base,strlen(base)))return 0;
 const char *rest=path+strlen(base);
 if((strncmp(rest,"/Backups/ledger-",16)&&strncmp(rest,"/Before-Upgrade/ledger-",sizeof "/Before-Upgrade/ledger-"-1))||strchr(rest+1,'/')!=strrchr(rest,'/'))return 0;
 sqlite3 *db=0;ST*t=0;int status=0;
 if(connectDB(path,&db,1)&&validDB(db)&&!sqlite3_prepare_v2(db,
 "SELECT document,(SELECT json_group_array(json_object('id',id,'source',source,'time',time,'kind',kind,'merchant',merchant,'gross',gross,'refund',refund,'category',category,'origin',origin)) FROM transactions) FROM ledger WHERE id=1",-1,&t,0)&&sqlite3_step(t)==SROW){
  const char *doc=(const char*)sqlite3_column_text(t,0), *rows=(const char*)sqlite3_column_text(t,1);
  if(doc&&rows)status=commitLedger(expected,doc,rows);
 }
 sqlite3_finalize(t);if(db)sqlite3_close(db);return status;
}
