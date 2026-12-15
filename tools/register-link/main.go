package main
import ("os";"fmt";"path/filepath";"strings";"time";"bufio";"runtime")
func run()error{
 if len(os.Args)==4&&os.Args[1]=="--check-copy"&&runtime.GOOS=="linux"{
   b,e:=os.ReadFile(os.Args[2]);if e!=nil{return e}
   s,e:=patch(string(b));if e!=nil{return e};return os.WriteFile(os.Args[3],[]byte(s),0600)
 }
 local:=os.Getenv("LOCALAPPDATA");if runtime.GOOS!="windows"||!filepath.IsAbs(local){return fmt.Errorf("Windows installation required")}
 var found []string
 for _,v:=range []string{"BakeAndGrillSQLite","BakeAndGrillPublicPOS"}{
  f:=filepath.Join(local,v,"Application","Bake-and-Grill-POS.html")
  if _,e:=os.Stat(f);e==nil{found=append(found,f)}
 }
 if len(found)==0{return fmt.Errorf("No supported Windows POS found. No files changed.")}
 for i,f:=range found{fmt.Println(i+1,f)}
 scanner:=bufio.NewScanner(os.Stdin)
 index:=0
 if len(found)>1{fmt.Print("Select the register to update (1 or 2): ");if !scanner.Scan()||(scanner.Text()!="1"&&scanner.Text()!="2"){return fmt.Errorf("Cancelled")};if scanner.Text()=="2"{index=1}}
 f:=found[index];base:=filepath.Dir(filepath.Dir(f))
 for _,v:=range []string{"Active.json","Ready.json"}{
  if _,err:=os.Stat(filepath.Join(base,"Updates",v));!os.IsNotExist(err){return fmt.Errorf("Signed release detected. Use your signed release channel. No change made.")}
 }
 info,err:=os.Lstat(f);if err!=nil||!info.Mode().IsRegular(){return fmt.Errorf("Invalid installation")}
 b,e:=os.ReadFile(f);if e!=nil{return e}
 s,e:=patch(string(b));if e!=nil{return e}
 fmt.Println("Close POS and the connection window first. Keep a full backup.")
 fmt.Println("Updates only the POS interface. Database, activation and settings are unchanged.")
 fmt.Print("Type UPDATE to proceed: ");if !scanner.Scan()||strings.TrimSpace(scanner.Text())!="UPDATE"{return fmt.Errorf("Cancelled")}
 bak:=f+time.Now().Format(".before-sync-20060102-150405.bak")
 if err:=os.WriteFile(bak,b,0600);err!=nil{return err}
 fmt.Println("Backup:",bak)
 temp,err:=os.CreateTemp(filepath.Dir(f),"bg-sync-*.tmp");if err!=nil{return err};defer os.Remove(temp.Name())
 _,err=temp.WriteString(s);closeErr:=temp.Close();if err!=nil{return err};if closeErr!=nil{return closeErr}
 if current,err:=os.ReadFile(f);err!=nil||string(current)!=string(b){return fmt.Errorf("POS changed during update. Please retry")}
 if err:=os.Rename(temp.Name(),f);err!=nil{return err}
 fmt.Println("Updated. Reopen POS as Owner. In Website orders connect Master once, then select Remember on a private register. Leave both windows open.")
 return nil
}
func main(){fmt.Println("Bake & Grill | Windows POS | Register sync 2.0");err:=run();if err!=nil{fmt.Println(err)};if runtime.GOOS=="windows"{fmt.Print("Press Enter to close.");bufio.NewScanner(os.Stdin).Scan()};if err!=nil{os.Exit(1)}}
