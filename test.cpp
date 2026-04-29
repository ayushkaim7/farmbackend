#include <iostream>
#include <vector>
#include <stack>
#include <cmath>
using namespace std;

vector<int> func(vector<int>& balls) {
    stack<int> st;
    
    for (int i : balls) {

        bool check = false;
        while (!st.empty() && i < 0 && st.top() > 0) {
            int left = st.top();   
            int right = abs(i); 
            
            if (right > left) {
                st.pop();
            } else if (right == left) {
                st.pop();
                check = true;
                break;
            } else {
                check = true;
                break;
            }
        }
        
        if (!check) {
            st.push(i);
        }
    }
    vector<int> result(st.size());
    for (int i = result.size() - 1; i >= 0; i--) {
        result[i] = st.top();
        st.pop();
    }
    
    return result;
}

int main() {
    // Test Case 1
    vector<int> test1 = {5, 10, -5};
    vector<int> res1 = ballCollision(test1);
    cout << "Test 1: [";
    for (int i = 0; i < res1.size(); i++)
        cout << res1[i] << (i + 1 < res1.size() ? ", " : "");
    cout << "]" << endl;

    // Test Case 2
    vector<int> test2 = {8, -8};
    vector<int> res2 = ballCollision(test2);
    cout << "Test 2: [";
    for (int i = 0; i < res2.size(); i++)
        cout << res2[i] << (i + 1 < res2.size() ? ", " : "");
    cout << "]" << endl;

    // Main Problem
    vector<int> test3 = {-11, 5, 10, 5, 6, 7, -2, -8, 9, -10, 3, -5, 8};
    vector<int> res3 = ballCollision(test3);
    cout << "Main:   [";
    for (int i = 0; i < res3.size(); i++)
        cout << res3[i] << (i + 1 < res3.size() ? ", " : "");
    cout << "]" << endl;

    return 0;
}