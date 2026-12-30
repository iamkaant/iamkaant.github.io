---
layout: post
title: "An alien detector with Arduino"
date: 2026-12-25 12:00:00
categories: arduino
tags: arduino
---

I've just started to learn Arduino, and this is a small project that I used to familiarize myself with how to use LED displays, ultrasonic distance sensors and servos. The idea is to build a radar -- a distance meter is mechanically attached to a servo and sweeps the angles. Measured distances to the closest objects is plotted on the screen. To attach the distance meter to the servo, I used a piece of cardboard and a rubber band. 

A few things I learned:

 - If the outgoing chirp of the distance meter doesn't arrive, it will listen for 1 s, which breakes the sweep cycle. `ECHO_TIMEOUT_US` is necessary.
  - The servo takes a lot of power, so it needs a power source separate from USB attached to the Arduino. The ground must be shared, or the signals get scrambled.
 - Working with a display, even as small as 128x64, still takes a lot of RAM, so you have to use tricks not to keep objects in memory all the time. 

## Hardware:
 - Arduino Uno
 - Ultrasonic Distance Sensor HC-SR04 
 - MG90S Servo 
 - SSD1315 OLED display 


## Design

<div style="position: relative; width: 100%; padding-top: calc(max(56.25%, 400px));">
  <iframe src="https://app.cirkitdesigner.com/project/24b8403f-d5eb-4c08-b446-a77f61ab2d1b?view=interactive_preview" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: none;"></iframe>
</div>
<p style="margin-top: 5px;">Edit this project interactively in <a href="https://app.cirkitdesigner.com/project/24b8403f-d5eb-4c08-b446-a77f61ab2d1b" target="_blank">Cirkit Designer</a>.</p>


## Code
``` c
// VCC(Red wire) - 5V
// SIG(yellow/orange) - D8
// GND(Black/Brown) - GND
/// display A4 SDA A5 SCK
/// ultrasonic trig 9 echo 10

#include <Servo.h>
#include <U8g2lib.h>
#include <Wire.h>
#include <stdio.h>

// https://www.researchgate.net/publication/51873087_High_Accuracy_Acoustic_Relative_Humidity_Measurement_in_Duct_Flow_with_Air
U8G2_SSD1306_128X64_NONAME_1_HW_I2C u8g2(U8G2_R2, U8X8_PIN_NONE);

Servo servo;

// defines pins numbers
const int trigPin = 9;
const int echoPin = 10;
const unsigned long ECHO_TIMEOUT_US = 30000UL; // ~5 m; longer = no echo
long duration;
int distance;
int MAX_DISTANCE = 500;
int angle = 0;
char buffer[50];
char buffer1[50];
constexpr int max_angle = 120;
constexpr int num_pos = 13;
constexpr int arr_size = num_pos * 2 - 2;
int angles[arr_size] = {};

constexpr int length = sizeof(angles) / sizeof(angles[0]);
int x = 0; // coord on screen
double x1 = 0; //for coord on screen
int y = 0; //coord on screen
double y1 = 0;
int pos = 0; //number of scan point 0..3
int ys[num_pos] = {};
int xs[num_pos] = {};
void setup() {
  u8g2.begin();          // defaults to 0x3C (U8g2 uses 0x78 internally)
  Serial.begin(115200); // Starts the serial communication
  pinMode(trigPin, OUTPUT); // Sets the trigPin as an Output
  pinMode(echoPin, INPUT); // Sets the echoPin as an Input
  servo.attach(8);
  servo.write(angle);
}

int readDistanceCm() {
  if (digitalRead(echoPin) == HIGH) return -1;   // sensor latched (clone lockup)
  digitalWrite(trigPin, LOW);  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH); delayMicroseconds(10);
  digitalWrite(trigPin, LOW);
  unsigned long d = pulseIn(echoPin, HIGH, ECHO_TIMEOUT_US);
  return d ? (int)(d / 58) : -1;                 // µs → cm, -1 = invalid
}


void loop() 
{ 
    // filling the arrays
    for (int i=0; i < num_pos; i++) {
      angles[i] = max_angle / (num_pos - 1) * i;
      x1 = (float)angles[i] / ((float)max_angle / ((float)num_pos - 1.0));
      xs[i] = 5 + (int)x1 * ((128 - 10)/num_pos);
    }
    for (int i=num_pos; i < num_pos * 2 - 2; i++) {
      angles[i] = max_angle / (num_pos - 1) * (2 * num_pos - 2 - i);
    }                        

  for (int i = 0; i < length; i++)  
  {          
    servo.write(angles[i]);
    delay(150);
    Serial.println(angles[i]); 
    sprintf(buffer,  "Angle: %d", angles[i]);
    int d = readDistanceCm();
    if (d < 0) { delay(60); d = readDistanceCm(); }   // one retry; HC-SR04 wants ≥60 ms between pings
    if (d >= 0) { distance = min(d, MAX_DISTANCE); /* update ys[pos] */ }   // else keep the previous point
    sprintf(buffer1,  "Distance: %d", distance);
    // Prints the distance on the Serial Monitor
    Serial.print("Distance: ");
    Serial.println(distance);
    if (distance > MAX_DISTANCE) {
      distance = MAX_DISTANCE;
    }
    y1 = (float)distance/(float)MAX_DISTANCE * 64; 
    y = (int)y1;
    pos = angles[i]/ ((float)max_angle / ((float)num_pos - 1.0));
    ys[pos] = y;

    u8g2.firstPage();
    do {
      u8g2.setFont(u8g2_font_ncenB08_tr);
      for (int j = 0; j < num_pos; j++)
      {
        u8g2.drawCircle(xs[j], ys[j], 3);
      }
  } while (u8g2.nextPage());          
    delay(150);       
  } 
}
```