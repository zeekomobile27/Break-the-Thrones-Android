using System;
using System.Collections.Generic;
using System.Text;
namespace LordsOfTheValley.UI
{
    // Shapes standard Arabic contextual letters without modifying the logical
    // value entered by the player. Latin/numeric runs keep their order.
    public static class ArabicText
    {
        private readonly struct Form
        {public readonly char iso,fin,init,med;public Form(char a,char b,char c,char d){iso=a;fin=b;init=c;med=d;}}
        private static readonly Dictionary<char,Form> forms=new Dictionary<char,Form>{
            ['\u0621']=new Form('\ufe80','\u0000','\u0000','\u0000'),
            ['\u0622']=new Form('\ufe81','\ufe82','\u0000','\u0000'),
            ['\u0623']=new Form('\ufe83','\ufe84','\u0000','\u0000'),
            ['\u0624']=new Form('\ufe85','\ufe86','\u0000','\u0000'),
            ['\u0625']=new Form('\ufe87','\ufe88','\u0000','\u0000'),
            ['\u0626']=new Form('\ufe89','\ufe8a','\ufe8b','\ufe8c'),
            ['\u0627']=new Form('\ufe8d','\ufe8e','\u0000','\u0000'),
            ['\u0628']=new Form('\ufe8f','\ufe90','\ufe91','\ufe92'),
            ['\u0629']=new Form('\ufe93','\ufe94','\u0000','\u0000'),
            ['\u062a']=new Form('\ufe95','\ufe96','\ufe97','\ufe98'),
            ['\u062b']=new Form('\ufe99','\ufe9a','\ufe9b','\ufe9c'),
            ['\u062c']=new Form('\ufe9d','\ufe9e','\ufe9f','\ufea0'),
            ['\u062d']=new Form('\ufea1','\ufea2','\ufea3','\ufea4'),
            ['\u062e']=new Form('\ufea5','\ufea6','\ufea7','\ufea8'),
            ['\u062f']=new Form('\ufea9','\ufeaa','\u0000','\u0000'),
            ['\u0630']=new Form('\ufeab','\ufeac','\u0000','\u0000'),
            ['\u0631']=new Form('\ufead','\ufeae','\u0000','\u0000'),
            ['\u0632']=new Form('\ufeaf','\ufeb0','\u0000','\u0000'),
            ['\u0633']=new Form('\ufeb1','\ufeb2','\ufeb3','\ufeb4'),
            ['\u0634']=new Form('\ufeb5','\ufeb6','\ufeb7','\ufeb8'),
            ['\u0635']=new Form('\ufeb9','\ufeba','\ufebb','\ufebc'),
            ['\u0636']=new Form('\ufebd','\ufebe','\ufebf','\ufec0'),
            ['\u0637']=new Form('\ufec1','\ufec2','\ufec3','\ufec4'),
            ['\u0638']=new Form('\ufec5','\ufec6','\ufec7','\ufec8'),
            ['\u0639']=new Form('\ufec9','\ufeca','\ufecb','\ufecc'),
            ['\u063a']=new Form('\ufecd','\ufece','\ufecf','\ufed0'),
            ['\u0641']=new Form('\ufed1','\ufed2','\ufed3','\ufed4'),
            ['\u0642']=new Form('\ufed5','\ufed6','\ufed7','\ufed8'),
            ['\u0643']=new Form('\ufed9','\ufeda','\ufedb','\ufedc'),
            ['\u0644']=new Form('\ufedd','\ufede','\ufedf','\ufee0'),
            ['\u0645']=new Form('\ufee1','\ufee2','\ufee3','\ufee4'),
            ['\u0646']=new Form('\ufee5','\ufee6','\ufee7','\ufee8'),
            ['\u0647']=new Form('\ufee9','\ufeea','\ufeeb','\ufeec'),
            ['\u0648']=new Form('\ufeed','\ufeee','\u0000','\u0000'),
            ['\u0649']=new Form('\ufeef','\ufef0','\ufbe8','\ufbe9'),
            ['\u064a']=new Form('\ufef1','\ufef2','\ufef3','\ufef4'),
            ['\u0671']=new Form('\ufb50','\ufb51','\u0000','\u0000'),
            ['\u0677']=new Form('\ufbdd','\u0000','\u0000','\u0000'),
            ['\u0679']=new Form('\ufb66','\ufb67','\ufb68','\ufb69'),
            ['\u067a']=new Form('\ufb5e','\ufb5f','\ufb60','\ufb61'),
            ['\u067b']=new Form('\ufb52','\ufb53','\ufb54','\ufb55'),
            ['\u067e']=new Form('\ufb56','\ufb57','\ufb58','\ufb59'),
            ['\u067f']=new Form('\ufb62','\ufb63','\ufb64','\ufb65'),
            ['\u0680']=new Form('\ufb5a','\ufb5b','\ufb5c','\ufb5d'),
            ['\u0683']=new Form('\ufb76','\ufb77','\ufb78','\ufb79'),
            ['\u0684']=new Form('\ufb72','\ufb73','\ufb74','\ufb75'),
            ['\u0686']=new Form('\ufb7a','\ufb7b','\ufb7c','\ufb7d'),
            ['\u0687']=new Form('\ufb7e','\ufb7f','\ufb80','\ufb81'),
            ['\u0688']=new Form('\ufb88','\ufb89','\u0000','\u0000'),
            ['\u068c']=new Form('\ufb84','\ufb85','\u0000','\u0000'),
            ['\u068d']=new Form('\ufb82','\ufb83','\u0000','\u0000'),
            ['\u068e']=new Form('\ufb86','\ufb87','\u0000','\u0000'),
            ['\u0691']=new Form('\ufb8c','\ufb8d','\u0000','\u0000'),
            ['\u0698']=new Form('\ufb8a','\ufb8b','\u0000','\u0000'),
            ['\u06a4']=new Form('\ufb6a','\ufb6b','\ufb6c','\ufb6d'),
            ['\u06a6']=new Form('\ufb6e','\ufb6f','\ufb70','\ufb71'),
            ['\u06a9']=new Form('\ufb8e','\ufb8f','\ufb90','\ufb91'),
            ['\u06ad']=new Form('\ufbd3','\ufbd4','\ufbd5','\ufbd6'),
            ['\u06af']=new Form('\ufb92','\ufb93','\ufb94','\ufb95'),
            ['\u06b1']=new Form('\ufb9a','\ufb9b','\ufb9c','\ufb9d'),
            ['\u06b3']=new Form('\ufb96','\ufb97','\ufb98','\ufb99'),
            ['\u06ba']=new Form('\ufb9e','\ufb9f','\u0000','\u0000'),
            ['\u06bb']=new Form('\ufba0','\ufba1','\ufba2','\ufba3'),
            ['\u06be']=new Form('\ufbaa','\ufbab','\ufbac','\ufbad'),
            ['\u06c0']=new Form('\ufba4','\ufba5','\u0000','\u0000'),
            ['\u06c1']=new Form('\ufba6','\ufba7','\ufba8','\ufba9'),
            ['\u06c5']=new Form('\ufbe0','\ufbe1','\u0000','\u0000'),
            ['\u06c6']=new Form('\ufbd9','\ufbda','\u0000','\u0000'),
            ['\u06c7']=new Form('\ufbd7','\ufbd8','\u0000','\u0000'),
            ['\u06c8']=new Form('\ufbdb','\ufbdc','\u0000','\u0000'),
            ['\u06c9']=new Form('\ufbe2','\ufbe3','\u0000','\u0000'),
            ['\u06cb']=new Form('\ufbde','\ufbdf','\u0000','\u0000'),
            ['\u06cc']=new Form('\ufbfc','\ufbfd','\ufbfe','\ufbff'),
            ['\u06d0']=new Form('\ufbe4','\ufbe5','\ufbe6','\ufbe7'),
            ['\u06d2']=new Form('\ufbae','\ufbaf','\u0000','\u0000'),
            ['\u06d3']=new Form('\ufbb0','\ufbb1','\u0000','\u0000'),
        };
        private static bool IsArabic(char c)=>c>='\u0600'&&c<='\u06ff'||c>='\ufb50'&&c<='\ufeff';
        public static string Shape(string text)
        {
            if(string.IsNullOrEmpty(text))return text;
            var chars=text.ToCharArray();bool rtl=false;
            for(int i=0;i<chars.Length;i++)if(IsArabic(chars[i]))rtl=true;
            if(!rtl)return text;
            var outChars=(char[])chars.Clone();
            for(int i=0;i<chars.Length;i++){
                if(!forms.TryGetValue(chars[i],out var f))continue;
                bool p=i>0&&forms.TryGetValue(chars[i-1],out var pf)&&pf.init!='\0'&&f.fin!='\0';
                bool n=i+1<chars.Length&&forms.TryGetValue(chars[i+1],out var nf)&&nf.fin!='\0'&&f.init!='\0';
                outChars[i]=p&&n&&f.med!='\0'?f.med:p?f.fin:n?f.init:f.iso;
            }
            // Reverse the RTL line, then preserve contiguous ASCII/digit runs.
            Array.Reverse(outChars);
            for(int i=0;i<outChars.Length;){
                if(IsArabic(outChars[i])||char.IsWhiteSpace(outChars[i])){i++;continue;}
                int j=i+1;while(j<outChars.Length&&!IsArabic(outChars[j])&&!char.IsWhiteSpace(outChars[j]))j++;
                Array.Reverse(outChars,i,j-i);i=j;
            }
            return new string(outChars);
        }
    }
}
